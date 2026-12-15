import { computed, Injectable, signal } from '@angular/core';

import {
  ASSISTANT_MODE_PARAM,
  AssistantContext,
  AssistantHostAuth,
  AssistantMode,
  AssistantToHostMessage,
} from 'assistant-contract';

/** Assistant side abstraction over the channel to the embedding host. */
export abstract class HostBridge {
  readonly #context = signal<AssistantContext | null>(null);
  readonly #open = signal(true);
  readonly #hostAuth = signal<AssistantHostAuth | null>(null);
  readonly #mode = signal<AssistantMode | null>(null);

  readonly context = this.#context.asReadonly();
  readonly open = this.#open.asReadonly();
  /** What the host shares about its signed in user, `null` until the host sent anything. */
  readonly hostAuth = this.#hostAuth.asReadonly();
  readonly embedded = computed(() => this.#context() !== null);
  /** `assistant` (embedded, single thread) or `harness` (standalone tab, multiple threads), `null` until known. */
  readonly mode = this.#mode.asReadonly();

  abstract send(message: AssistantToHostMessage): void;

  protected receiveContext(context: AssistantContext): void {
    // drop stale / out of order updates
    const current = this.#context();
    if (current && current.revision >= context.revision) return;
    this.#context.set(context);
  }

  protected receiveVisibility(open: boolean): void {
    this.#open.set(open);
  }

  protected receiveAuth(auth: AssistantHostAuth): void {
    this.#hostAuth.set(auth);
  }

  protected receiveMode(mode: AssistantMode): void {
    this.#mode.set(mode);
  }
}

const MODE_STORAGE_KEY = 'assistant-mode';

/** `?mode=` of the launch URL, kept per tab because the OIDC redirects come back without it. */
export function readLaunchMode(fallback: AssistantMode): AssistantMode {
  const fromUrl = new URLSearchParams(location.search).get(ASSISTANT_MODE_PARAM);
  if (fromUrl === 'assistant' || fromUrl === 'harness') sessionStorage.setItem(MODE_STORAGE_KEY, fromUrl);
  const mode = sessionStorage.getItem(MODE_STORAGE_KEY);
  return mode === 'assistant' || mode === 'harness' ? mode : fallback;
}

/** Standalone (not embedded) fallback, e.g. when opening the assistant URL directly. */
@Injectable()
export class StandaloneHostBridge extends HostBridge {
  constructor() {
    super();
    this.receiveMode(readLaunchMode('harness'));
  }

  send(message: AssistantToHostMessage): void {
    console.info('[assistant] no host, dropping message', message);
  }
}
