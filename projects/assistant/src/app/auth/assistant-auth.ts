import { computed, signal } from '@angular/core';

export type AssistantAuthFlow = 'own-client' | 'host-token';

export type AssistantAuthStatus =
  | 'waiting-for-host'
  | 'authenticating'
  | 'authenticated'
  | 'login-required'
  | 'user-mismatch'
  | 'error';

export interface AuthLogEntry {
  time: number;
  text: string;
  kind: 'info' | 'success' | 'warn' | 'error';
}

export interface AuthAction {
  label: string;
  hint: string;
  run: () => void;
}

/** Verification result the demo backend returns with every response. */
export interface BackendCheck {
  accepted: boolean;
  reason: string;
  policy?: 'own-audience' | 'trusted-foreign-audience';
  sub?: string;
  azp?: string;
  aud?: string | string[];
  time: number;
}

const LOG_KEY = 'assistant-auth-log';

/** Assistant side view of "who am I and which token do I send to my backend". */
export abstract class AssistantAuth {
  abstract readonly flow: AssistantAuthFlow;
  abstract readonly clientId: string;
  abstract readonly title: string;
  abstract readonly description: string;
  abstract readonly actions: AuthAction[];

  readonly status = signal<AssistantAuthStatus>('waiting-for-host');
  readonly token = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly renewals = signal(0);
  readonly lastBackendCheck = signal<BackendCheck | null>(null);
  /** Survives the silent auth reloads of the iframe document (sessionStorage). */
  readonly log = signal<AuthLogEntry[]>(readStoredLog());

  readonly claims = computed(() => decodeJwt(this.token()));
  readonly expiresAt = computed(() => {
    const exp = this.claims()?.['exp'];
    return typeof exp === 'number' ? exp * 1000 : null;
  });

  protected addLog(text: string, kind: AuthLogEntry['kind'] = 'info'): void {
    this.log.update((log) => [{ time: Date.now(), text, kind }, ...log].slice(0, 60));
    sessionStorage.setItem(LOG_KEY, JSON.stringify(this.log()));
  }
}

function readStoredLog(): AuthLogEntry[] {
  try {
    return JSON.parse(sessionStorage.getItem(LOG_KEY) ?? '[]');
  } catch {
    return [];
  }
}

/** Display only, the backend is the one verifying signatures. */
export function decodeJwt(token: string | null): Record<string, unknown> | null {
  if (!token) return null;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
