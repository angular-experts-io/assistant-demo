import { Injectable } from '@angular/core';
import { AbstractSecurityStorage } from 'angular-auth-oidc-client';

/**
 * Only short lived protocol values survive the redirect round trip in `sessionStorage`,
 * tokens and user data stay in memory (lost on reload, re-acquired via IdP SSO session).
 */
const SESSION_KEYS = new Set([
  'redirect',
  'storageCustomParamsAuthRequest',
  'storageCodeFlowInProgress',
  'authWellKnownEndPoints',
  'storageSilentRenewRunning',
  'authStateControl',
  'authNonce',
  'codeVerifier',
  'popupauth',
]);

@Injectable({ providedIn: 'root' })
export class MemorySecurityStorage implements AbstractSecurityStorage {
  readonly #memory = new Map<string, Record<string, unknown>>();

  read(key: string): string | null {
    const session = sessionStorage.getItem(key);
    const memory = this.#memory.get(key);
    if (!session && !memory) return null;
    return JSON.stringify({ ...(session ? JSON.parse(session) : {}), ...(memory ?? {}) });
  }

  write(key: string, value: string): void {
    const session: Record<string, unknown> = {};
    const memory: Record<string, unknown> = {};
    Object.entries(JSON.parse(value) as Record<string, unknown>).forEach(([name, entry]) =>
      SESSION_KEYS.has(name) ? (session[name] = entry) : (memory[name] = entry),
    );
    sessionStorage.setItem(key, JSON.stringify(session));
    this.#memory.set(key, memory);
  }

  remove(key: string): void {
    sessionStorage.removeItem(key);
    this.#memory.delete(key);
  }

  clear(): void {
    sessionStorage.clear();
    this.#memory.clear();
  }
}
