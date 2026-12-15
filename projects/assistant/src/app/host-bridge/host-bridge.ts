import { computed, Injectable, signal } from '@angular/core';

import { AssistantContext, AssistantHostAuth, AssistantToHostMessage } from 'assistant-contract';

/** Assistant side abstraction over the channel to the embedding host. */
export abstract class HostBridge {
  readonly #context = signal<AssistantContext | null>(null);
  readonly #open = signal(true);
  readonly #hostAuth = signal<AssistantHostAuth | null>(null);

  readonly context = this.#context.asReadonly();
  readonly open = this.#open.asReadonly();
  /** What the host shares about its signed in user, `null` until the host sent anything. */
  readonly hostAuth = this.#hostAuth.asReadonly();
  readonly embedded = computed(() => this.#context() !== null);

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
}

/** Standalone (not embedded) fallback, e.g. when opening the assistant URL directly. */
@Injectable()
export class StandaloneHostBridge extends HostBridge {
  send(message: AssistantToHostMessage): void {
    console.info('[assistant] no host, dropping message', message);
  }
}
