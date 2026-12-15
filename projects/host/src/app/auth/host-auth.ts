import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { EventTypes, OidcSecurityService, PublicEventsService } from 'angular-auth-oidc-client';
import { firstValueFrom } from 'rxjs';

import { AssistantHostAuth } from 'assistant-contract';

export type HostAuthStatus = 'checking' | 'authenticated' | 'redirecting' | 'error';

export interface AuthLogEntry {
  time: number;
  text: string;
  kind: 'info' | 'success' | 'warn' | 'error';
}

export interface HostSession {
  accessToken: string;
  claims: Record<string, unknown>;
  userData: Record<string, unknown>;
  expiresAt: number;
}

const RETURN_URL_KEY = 'host-return-url';

@Injectable({ providedIn: 'root' })
export class HostAuth {
  readonly #oidc = inject(OidcSecurityService);

  readonly status = signal<HostAuthStatus>('checking');
  readonly session = signal<HostSession | null>(null);
  readonly error = signal<string | null>(null);
  readonly renewals = signal(0);
  readonly log = signal<AuthLogEntry[]>([]);

  /** What the launcher shares with the assistant (token is stripped in iframe mode). */
  readonly assistantAuth = computed<AssistantHostAuth | null>(() => {
    const session = this.session();
    if (!session) return this.status() === 'checking' ? null : { user: null };
    return {
      user: {
        sub: String(session.claims['sub']),
        loginHint: String(session.userData['preferred_username'] ?? ''),
        name: session.userData['name'] as string | undefined,
      },
      accessToken: session.accessToken,
    };
  });

  constructor() {
    const subscription = inject(PublicEventsService)
      .registerForEvents()
      .subscribe((event) => this.#onEvent(event.type, event.value));
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  /** App initializer: process callback or start the code flow redirect (auto login). */
  async init(): Promise<void> {
    try {
      const result = await firstValueFrom(this.#oidc.checkAuth());
      if (result.isAuthenticated) {
        await this.#refreshSession();
        this.status.set('authenticated');
        if (location.pathname === '/login-callback') {
          history.replaceState(null, '', sessionStorage.getItem(RETURN_URL_KEY) ?? '/');
        }
        sessionStorage.removeItem(RETURN_URL_KEY);
        return;
      }
      if (result.errorMessage) throw new Error(result.errorMessage);
    } catch (error) {
      // never auto redirect after a failed callback, that could loop
      this.status.set('error');
      this.error.set(error instanceof Error ? error.message : String(error));
      this.#addLog(`Sign-in failed: ${this.error()}`, 'error');
      return;
    }
    this.login();
    return new Promise(() => {}); // keep bootstrap pending while the browser navigates to the IdP
  }

  login(): void {
    if (location.pathname !== '/login-callback') {
      sessionStorage.setItem(RETURN_URL_KEY, location.pathname + location.search);
    }
    this.status.set('redirecting');
    this.#oidc.authorize();
  }

  logout(): void {
    this.#oidc.logoff().subscribe();
  }

  renew(): void {
    this.#addLog('Manual renew requested', 'info');
    this.#oidc.forceRefreshSession().subscribe({
      error: (error: unknown) => this.#addLog(`Renew failed: ${String(error)}`, 'error'),
    });
  }

  async #refreshSession(): Promise<void> {
    const [accessToken, claims, userData] = await Promise.all([
      firstValueFrom(this.#oidc.getAccessToken()),
      firstValueFrom(this.#oidc.getPayloadFromAccessToken()),
      firstValueFrom(this.#oidc.userData$),
    ]);
    if (!accessToken) return this.session.set(null);
    this.session.set({
      accessToken,
      claims,
      userData: userData.userData ?? {},
      expiresAt: Number(claims['exp']) * 1000,
    });
  }

  #onEvent(type: EventTypes, value: unknown): void {
    switch (type) {
      case EventTypes.CheckingAuth:
        return this.#addLog('checkAuth: looking for callback params / stored session', 'info');
      case EventTypes.CheckingAuthFinished:
        return this.#addLog('checkAuth finished', 'info');
      case EventTypes.CheckingAuthFinishedWithError:
        return this.#addLog(`checkAuth error: ${String(value)}`, 'error');
      case EventTypes.SilentRenewStarted:
        return this.#addLog('Renew started (refresh_token grant)', 'info');
      case EventTypes.SilentRenewFailed:
        this.#addLog('Renew failed, IdP session or refresh token expired → full redirect', 'error');
        return this.login();
      case EventTypes.NewAuthenticationResult: {
        const result = value as { isAuthenticated: boolean; isRenewProcess: boolean };
        if (!result.isAuthenticated) return this.#addLog('Authentication result: not authenticated', 'warn');
        if (result.isRenewProcess) this.renewals.update((count) => count + 1);
        this.#addLog(result.isRenewProcess ? 'New tokens from refresh' : 'Tokens received (code + PKCE exchanged)', 'success');
        void this.#refreshSession();
        return;
      }
      case EventTypes.TokenExpired:
        return this.#addLog('Access token expired', 'warn');
    }
  }

  #addLog(text: string, kind: AuthLogEntry['kind']): void {
    this.log.update((log) => [{ time: Date.now(), text, kind }, ...log].slice(0, 50));
  }
}
