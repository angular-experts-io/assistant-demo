import { ChangeDetectionStrategy, Component } from '@angular/core';

import { Chat } from './chat/chat';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Chat],
  template: `<app-chat />`,
  styles: `
    :host {
      display: block;
      height: 100vh;
    }
  `,
})
export class App {}
