import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe, JsonPipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatExpansionModule } from '@angular/material/expansion';

import { readAssistantMode } from '../../assistant-integration';
import { HostAuth } from '../../auth/host-auth';
import { HOST_API, hostAuthConfig, IDP_AUTHORITY } from '../../auth/host-auth.config';

interface ConfigRow {
  key: string;
  value: string;
  why: string;
}

@Component({
  selector: 'app-auth-flows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, JsonPipe, MatButtonModule, MatCardModule, MatExpansionModule, NgTemplateOutlet],
  templateUrl: './auth-flows.html',
  styleUrl: './auth-flows.scss',
})
export default class AuthFlows {
  readonly #http = inject(HttpClient);
  protected readonly auth = inject(HostAuth);
  protected readonly mode = readAssistantMode();
  protected readonly authority = IDP_AUTHORITY;

  protected readonly now = signal(Date.now());
  protected readonly expiresIn = computed(() => {
    const session = this.auth.session();
    return session ? Math.max(0, Math.round((session.expiresAt - this.now()) / 1000)) : null;
  });
  protected readonly apiResult = signal<unknown>(null);

  protected readonly idpConfig: ConfigRow[] = [
    { key: 'Issuer', value: IDP_AUTHORITY, why: 'One realm for all apps, so one SSO session covers host and assistant.' },
    { key: 'Clients', value: 'demo-host, demo-assistant (public)', why: 'Each independently deployed SPA is its own client with its own redirect URIs and audience.' },
    { key: 'PKCE', value: 'required, S256', why: 'Public SPA clients have no secret. Authorize requests without a code challenge are rejected.' },
    { key: 'Redirect URIs', value: 'http://localhost:4444/* · http://localhost:4445/*', why: 'Codes are only delivered to registered origins. An app can only run the flow on an origin registered for its client.' },
    { key: 'Web origins', value: 'host 4444 · assistant 4445', why: 'CORS for the token and userinfo endpoints, the SPA exchanges the code via XHR.' },
    { key: 'Audience mapper', value: 'host-api · assistant-api', why: 'Access tokens name the API they are meant for, resource servers check aud.' },
    { key: 'Access token lifespan', value: '120 s (short on purpose)', why: 'Renewals become visible. Clients renew 30 s before expiry using the refresh token.' },
    { key: 'SSO session idle / max', value: '30 min / 10 h', why: 'Refresh tokens die with the SSO session. After that a new authorize round trip is needed.' },
    { key: 'Login page headers', value: "X-Frame-Options: SAMEORIGIN · frame-ancestors 'self'", why: 'Interactive login can never be rendered inside an iframe (clickjacking protection).' },
    { key: 'Session cookies', value: 'Secure; SameSite=None', why: 'Sent on embedded requests. Still only reliable when the IdP is same-site with the top-level page.' },
    { key: 'prompt=none', value: 'supported', why: 'With an existing SSO session the IdP redirects back immediately with a code and renders nothing.' },
  ];

  protected readonly clientConfig: ConfigRow[] = [
    { key: 'authority', value: String(hostAuthConfig.authority), why: 'Discovery document, keys and endpoints are loaded from here.' },
    { key: 'clientId', value: String(hostAuthConfig.clientId), why: 'The assistant uses demo-assistant. Borrowing the host id is the legacy web component workaround.' },
    { key: 'responseType', value: 'code', why: 'Authorization code flow, PKCE handled by the library.' },
    { key: 'redirectUrl', value: String(hostAuthConfig.redirectUrl), why: 'Full page redirect target. Must be on the origin of the running app.' },
    { key: 'postLogoutRedirectUri', value: String(hostAuthConfig.postLogoutRedirectUri), why: 'Where end-session sends the browser back to.' },
    { key: 'scope', value: String(hostAuthConfig.scope), why: 'Minimal OIDC scopes, refresh token is issued for the code flow.' },
    { key: 'useRefreshToken + silentRenew', value: 'true + true', why: 'Renewal via refresh_token grant over XHR, no hidden iframe needed while the refresh token lives.' },
    { key: 'renewTimeBeforeTokenExpiresInSeconds', value: String(hostAuthConfig.renewTimeBeforeTokenExpiresInSeconds), why: 'Renew shortly before the access token expires.' },
    { key: 'startCheckSession', value: 'false', why: 'No session status iframe polling.' },
    { key: 'storage', value: 'memory + sessionStorage (protocol state only)', why: 'Tokens are kept in memory. State, nonce and PKCE verifier must survive the redirect.' },
    { key: 'on renew failure', value: 'authorize() full redirect', why: 'Fine for a top-level app. Not possible for an embedded assistant (see constraints).' },
    { key: 'secureRoutes', value: HOST_API, why: 'The interceptor only attaches the token to the host API.' },
  ];

  protected readonly tradeoffs = {
    iframe: {
      pros: [
        'No token sharing, the assistant gets its own token with its own audience',
        'Independent deploy, framework and release cycle',
        'Host needs no auth code for the assistant, only sends user hints',
      ],
      cons: [
        'Extra client registration in the IdP (redirect URI, web origin)',
        'One extra invisible redirect on first load (prompt=none round trip)',
        'Silent SSO needs IdP and host on the same site, otherwise the IdP cookie is blocked in the iframe',
      ],
    },
    hostToken: {
      pros: ['Zero extra auth round trips', 'No client registration', 'No redirects or popups'],
      cons: [
        'Assistant backend must trust tokens of every host client and their scopes',
        'Token lives in the shared JS realm, any host script can read it',
        'Assistant cannot run standalone',
      ],
    },
    borrowed: {
      pros: ['Element keeps its own token handling code'],
      cons: [
        'Not independent at all (host client id, host redirect URI)',
        'Fragile storage and callback collisions with the host client',
        'Tokens still in the shared JS realm',
      ],
    },
  };

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected callHostApi(): void {
    this.#http.get(`${HOST_API}/me`).subscribe({
      next: (result) => this.apiResult.set(result),
      error: (error: HttpErrorResponse) => this.apiResult.set(error.error ?? error.message),
    });
  }
}
