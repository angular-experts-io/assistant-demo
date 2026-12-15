import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  ViewEncapsulation,
} from '@angular/core';

import { ASSISTANT_PROTOCOL, AssistantContext, AssistantHostAuth } from 'assistant-contract';

import { AssistantAuth } from './auth/assistant-auth';
import { HostTokenAuth } from './auth/host-token-auth';
import { Chat } from './chat/chat';
import { ElementHostBridge } from './host-bridge/element-host-bridge';
import { HostBridge } from './host-bridge/host-bridge';

/** Web component entry point, registered as `<demo-assistant>` by `main.element.ts`. */
@Component({
  selector: 'app-assistant-element',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.ShadowDom,
  imports: [Chat],
  providers: [
    ElementHostBridge,
    { provide: HostBridge, useExisting: ElementHostBridge },
    { provide: AssistantAuth, useClass: HostTokenAuth },
  ],
  template: `<app-chat />`,
  styleUrl: './assistant-element.scss',
})
export class AssistantElement {
  readonly context = input<AssistantContext>();
  readonly open = input(true);
  readonly auth = input<AssistantHostAuth>();

  constructor() {
    const bridge = inject(ElementHostBridge);
    effect(() => bridge.setContext(this.context()));
    effect(() => bridge.setOpen(this.open()));
    effect(() => bridge.setAuth(this.auth()));
    bridge.send({ protocol: ASSISTANT_PROTOCOL, type: 'ready' });
  }
}
