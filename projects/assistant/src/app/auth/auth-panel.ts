import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';

import { HostBridge } from '../host-bridge/host-bridge';
import { AssistantAuth } from './assistant-auth';

@Component({
  selector: 'app-auth-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButtonModule],
  templateUrl: './auth-panel.html',
  styleUrl: './auth-panel.scss',
})
export class AuthPanel {
  protected readonly auth = inject(AssistantAuth);
  protected readonly hostAuth = inject(HostBridge).hostAuth;
  protected readonly origin = location.origin;

  readonly #now = signal(Date.now());
  protected readonly expiresIn = computed(() => {
    const expiresAt = this.auth.expiresAt();
    return expiresAt ? Math.max(0, Math.round((expiresAt - this.#now()) / 1000)) : null;
  });
  protected readonly sameUser = computed(() => {
    const hostSub = this.hostAuth()?.user?.sub;
    const ownSub = this.auth.claims()?.['sub'];
    return hostSub && ownSub ? hostSub === ownSub : null;
  });

  constructor() {
    const timer = setInterval(() => this.#now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
