import { ElementRef, inject, Injectable } from '@angular/core';

import {
  ASSISTANT_ELEMENT_EVENT,
  AssistantContext,
  AssistantHostAuth,
  AssistantMode,
  AssistantToHostMessage,
} from 'assistant-contract';

import { HostBridge } from './host-bridge';

/** Web component mode: inputs come via element properties, outputs as DOM events on the element. */
@Injectable()
export class ElementHostBridge extends HostBridge {
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  send(message: AssistantToHostMessage): void {
    this.#element.dispatchEvent(
      new CustomEvent(ASSISTANT_ELEMENT_EVENT, { detail: message, bubbles: true, composed: true }),
    );
  }

  setContext(context: AssistantContext | undefined): void {
    if (context) this.receiveContext(context);
  }

  setOpen(open: boolean): void {
    this.receiveVisibility(open);
  }

  setAuth(auth: AssistantHostAuth | undefined): void {
    if (auth) this.receiveAuth(auth);
  }

  setMode(mode: AssistantMode): void {
    this.receiveMode(mode);
  }
}
