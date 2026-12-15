import { DestroyRef, inject, Injectable, InjectionToken } from '@angular/core';

import {
  ASSISTANT_PROTOCOL,
  AssistantToHostMessage,
  HostToAssistantMessage,
  isAssistantMessage,
} from 'assistant-contract';

import { HostBridge, readLaunchMode } from './host-bridge';

/** Origins allowed to embed + talk to the assistant (also enforced via CSP `frame-ancestors`). */
export const ALLOWED_HOST_ORIGINS = new InjectionToken<string[]>('ALLOWED_HOST_ORIGINS');

@Injectable()
export class IframeHostBridge extends HostBridge {
  readonly #allowedOrigins = inject(ALLOWED_HOST_ORIGINS);
  #hostOrigin?: string;

  constructor() {
    super();
    this.receiveMode(readLaunchMode('assistant'));
    const listener = (event: MessageEvent) => {
      if (event.source !== window.parent || !this.#allowedOrigins.includes(event.origin)) return;
      if (!isAssistantMessage<HostToAssistantMessage>(event.data)) return;
      this.#hostOrigin = event.origin;
      if (event.data.type === 'context') this.receiveContext(event.data.context);
      if (event.data.type === 'visibility') this.receiveVisibility(event.data.open);
      if (event.data.type === 'auth') this.receiveAuth(event.data.auth);
    };
    window.addEventListener('message', listener);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('message', listener));
    this.send({ protocol: ASSISTANT_PROTOCOL, type: 'ready' });
  }

  send(message: AssistantToHostMessage): void {
    // before the host talked to us we don't know its origin, postMessage drops non matching targets
    const targets = this.#hostOrigin ? [this.#hostOrigin] : this.#allowedOrigins;
    targets.forEach((origin) => window.parent.postMessage(message, origin));
  }
}
