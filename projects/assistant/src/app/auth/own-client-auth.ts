import {
  DestroyRef,
  effect,
  EnvironmentProviders,
  inject,
  Injectable,
  makeEnvironmentProviders,
  provideAppInitializer,
  untracked,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  AbstractSecurityStorage,
  EventTypes,
  LogLevel,
  OidcSecurityService,
  OpenIdConfiguration,
  provideAuth,
  PublicEventsService,
} from 'angular-auth-oidc-client';
import { filter, firstValueFrom, of, timeout } from 'rxjs';

import { AssistantHostAuth } from 'assistant-contract';

import { HostBridge } from '../host-bridge/host-bridge';
import { AssistantAuth, AuthAction } from './assistant-auth';
import { MemorySecurityStorage } from './memory-security-storage';

/** Same options as the host, but its own client, redirect URI and (via the client) audience. */
export const assistantAuthConfig: OpenIdConfiguration = {
  authority: 'http://localhost:4447/realms/demo',
  clientId: 'demo-assistant',
  redirectUrl: `${location.origin}/login-callback`,
  postLogoutRedirectUri: location.origin,
  scope: 'openid profile email',
  responseType: 'code',
  silentRenew: true,
  useRefreshToken: true,
  renewTimeBeforeTokenExpiresInSeconds: 30,
  startCheckSession: false,
  ignoreNonceAfterRefresh: true,
  triggerAuthorizationResultEvent: true,
  // the IdP issues refresh tokens bound to the SSO session without offline_access
  disableRefreshTokenOfflineAccessScopeWarning: true,
  // the host keeps posting (non string) protocol messages into the iframe while the popup is open
  disableCleaningPopupOnInvalidMessage: true,
  logLevel: LogLevel.Warn,
};

const HOST_HINT_TIMEOUT = 2000;

/**
 * Iframe / standalone flow: the assistant is its own OIDC client. Inside the iframe it can only
 * authenticate silently (`prompt=none`, the IdP login page refuses to be framed) and falls back to
 * a popup when the IdP needs user interaction.
 */
@Injectable({ providedIn: 'root' })
export class OwnClientAuth extends AssistantAuth {
  readonly flow = 'own-client' as const;
  readonly clientId = String(assistantAuthConfig.clientId);
  readonly embedded = window.parent !== window;
  readonly title = this.embedded ? 'Iframe · own client · silent SSO' : 'Standalone · own client';
  readonly description = this.embedded
    ? 'Own OIDC client on its own origin. The host only shares user hints. The iframe signs in silently with prompt=none against the existing IdP session and gets tokens for its own audience. Interactive login only works in a popup.'
    : 'Opened directly, not embedded. A regular full page redirect sign in works like for any SPA.';
  readonly actions: AuthAction[] = this.embedded
    ? [
        { label: 'Renew now', hint: 'refresh_token grant over XHR', run: () => this.renew() },
        { label: 'Silent sign in again', hint: 'prompt=none, iframe reloads', run: () => void this.silentSignIn() },
        { label: 'Simulate login_required', hint: 'prompt=none + max_age=0', run: () => this.simulateLoginRequired() },
        { label: 'Sign in with popup', hint: 'fallback for login_required', run: () => this.signInWithPopup() },
        { label: 'Interactive login in iframe', hint: 'blocked by frame-ancestors, recover with ⟳', run: () => this.interactiveInIframe() },
      ]
    : [
        { label: 'Sign in', hint: 'full page redirect', run: () => this.signIn() },
        { label: 'Renew now', hint: 'refresh_token grant', run: () => this.renew() },
      ];

  readonly #oidc = inject(OidcSecurityService);
  readonly #bridge = inject(HostBridge);
  readonly #hostAuth$ = toObservable(this.#bridge.hostAuth);

  constructor() {
    super();
    const subscription = inject(PublicEventsService)
      .registerForEvents()
      .subscribe((event) => this.#onEvent(event.type, event.value));
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());

    // independent session, so make sure it belongs to the same person as the host session
    effect(() => {
      const hostSub = this.#bridge.hostAuth()?.user?.sub;
      const ownSub = this.claims()?.['sub'];
      untracked(() => {
        if (!hostSub || !ownSub) return;
        if (hostSub !== ownSub && this.status() !== 'user-mismatch') {
          this.status.set('user-mismatch');
          this.addLog(`sub ${ownSub} differs from host user ${hostSub}, refusing to answer`, 'error');
        } else if (hostSub === ownSub && this.status() === 'user-mismatch') {
          this.status.set('authenticated');
        }
      });
    });
  }

  async start(): Promise<void> {
    const params = new URLSearchParams(location.search);
    const isCallback = location.pathname === '/login-callback';

    if (isCallback && window.opener && !this.embedded) {
      // popup window: hand the callback URL to the opener (library popup protocol), it closes us
      window.opener.postMessage(location.href, location.origin);
      return;
    }
    if (isCallback && params.has('error')) {
      history.replaceState(null, '', '/');
      this.status.set('login-required');
      this.error.set(params.get('error'));
      this.addLog(
        `IdP answered error=${params.get('error')}: no usable SSO session without user interaction → sign in via popup`,
        'warn',
      );
      return;
    }

    if (isCallback) this.addLog('Back from IdP with ?code → exchanging code + PKCE verifier (CORS)');
    try {
      const result = await firstValueFrom(this.#oidc.checkAuth());
      if (isCallback) history.replaceState(null, '', '/');
      if (result.isAuthenticated) return this.#setAuthenticated(isCallback ? 'Tokens received for demo-assistant' : undefined);
      if (result.errorMessage) throw new Error(result.errorMessage);
    } catch (error) {
      return this.#fail(error);
    }

    if (!this.embedded) {
      // tokens live in memory only, so every tab load signs in again, instant when there is an SSO session
      this.status.set('authenticating');
      this.addLog('Standalone harness, not embedded: regular sign in with a full page redirect');
      this.signIn();
      return;
    }
    await this.silentSignIn();
  }

  /** Navigates the iframe document to the IdP, it comes back with a code or `error=login_required`. */
  async silentSignIn(extraParams: Record<string, string> = {}): Promise<void> {
    const hostAuth = await this.#waitForHostAuth();
    if (hostAuth && !hostAuth.user) {
      this.status.set('login-required');
      this.addLog('Host reports no signed in user, not even trying', 'warn');
      return;
    }
    const customParams: Record<string, string> = { prompt: 'none', ...extraParams };
    if (hostAuth?.user?.loginHint) customParams['login_hint'] = hostAuth.user.loginHint;
    this.status.set('authenticating');
    this.addLog(
      `Silent authorize, iframe navigates to IdP: ${Object.entries(customParams).map(([key, value]) => `${key}=${value}`).join(' ')}`,
    );
    this.#oidc.authorize(undefined, { customParams });
  }

  signInWithPopup(): void {
    const loginHint = this.#bridge.hostAuth()?.user?.loginHint;
    this.status.set('authenticating');
    this.addLog('Popup sign in: top-level window, so the IdP login page may render');
    this.#oidc
      .authorizeWithPopUp(loginHint ? { customParams: { login_hint: loginHint } } : undefined, { width: 480, height: 640 })
      .subscribe((result) => {
        if (result.isAuthenticated) {
          void this.#setAuthenticated('Tokens received via popup');
        } else {
          this.status.set('login-required');
          this.addLog(`Popup finished without tokens: ${result.errorMessage || 'unknown reason'}`, 'warn');
        }
      });
  }

  /** Demo: forces the IdP to want a fresh login, which `prompt=none` can't satisfy. */
  simulateLoginRequired(): void {
    void this.silentSignIn({ max_age: '0' });
  }

  /** Demo: interactive login inside the iframe, the IdP refuses to be framed. */
  interactiveInIframe(): void {
    this.status.set('authenticating');
    this.addLog('Interactive authorize inside the iframe (prompt=login), expect a blocked frame', 'warn');
    this.#oidc.authorize(undefined, { customParams: { prompt: 'login' } });
  }

  /** Standalone only: plain redirect flow. */
  signIn(): void {
    this.#oidc.authorize();
  }

  renew(): void {
    this.addLog('Manual renew requested');
    this.#oidc.forceRefreshSession().subscribe({ error: (error: unknown) => this.#fail(error) });
  }

  async #setAuthenticated(message?: string): Promise<void> {
    this.token.set(await firstValueFrom(this.#oidc.getAccessToken()));
    this.error.set(null);
    this.status.set('authenticated');
    if (message) this.addLog(`${message}, aud=${String(this.claims()?.['aud'])}`, 'success');
  }

  #fail(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.status.set('error');
    this.error.set(message);
    this.addLog(`Error: ${message}`, 'error');
  }

  #waitForHostAuth(): Promise<AssistantHostAuth | null> {
    if (this.#bridge.hostAuth()) return Promise.resolve(this.#bridge.hostAuth());
    this.status.set('waiting-for-host');
    this.addLog('Waiting for host user hint (sub, login_hint)');
    return firstValueFrom(
      this.#hostAuth$.pipe(
        filter((auth) => auth !== null),
        timeout({ first: HOST_HINT_TIMEOUT, with: () => of(null) }),
      ),
    );
  }

  #onEvent(type: EventTypes, value: unknown): void {
    switch (type) {
      case EventTypes.SilentRenewStarted:
        return this.addLog('Renew started (refresh_token grant)');
      case EventTypes.SilentRenewFailed:
        this.addLog('Refresh failed (IdP session idle / revoked) → silent authorize instead of redirect', 'warn');
        void this.silentSignIn();
        return;
      case EventTypes.TokenExpired:
        return this.addLog('Access token expired', 'warn');
      case EventTypes.NewAuthenticationResult: {
        const result = value as { isAuthenticated: boolean; isRenewProcess: boolean };
        if (result.isAuthenticated && result.isRenewProcess) {
          this.renewals.update((count) => count + 1);
          void this.#setAuthenticated('New tokens from refresh');
        }
      }
    }
  }
}

export function provideOwnClientAuth(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAuth({ config: assistantAuthConfig }),
    { provide: AbstractSecurityStorage, useExisting: MemorySecurityStorage },
    { provide: AssistantAuth, useExisting: OwnClientAuth },
    // not awaited: the chat renders right away and shows the auth progress
    provideAppInitializer(() => void inject(OwnClientAuth).start()),
  ]);
}
