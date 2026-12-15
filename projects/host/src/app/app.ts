import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatToolbarModule } from '@angular/material/toolbar';

import { AssistantContextService, AssistantLauncher } from 'assistant-launcher';

import { AssistantMode, readAssistantMode, switchAssistantMode } from './assistant-integration';
import { HostAuth } from './auth/host-auth';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    JsonPipe,
    MatToolbarModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatSlideToggleModule,
    AssistantLauncher,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly mode = readAssistantMode();
  protected readonly context = inject(AssistantContextService).context;
  protected readonly auth = inject(HostAuth);
  protected readonly showContext = signal(false);
  /** Auth payload as the assistant receives it in the current mode (token shortened for display). */
  protected readonly sharedAuth = computed(() => {
    const auth = this.auth.assistantAuth();
    if (!auth) return null;
    if (this.mode === 'iframe') return { user: auth.user };
    return { ...auth, accessToken: auth.accessToken ? `${auth.accessToken.slice(0, 24)}…` : undefined };
  });
  protected readonly navigation = [
    { path: '/dashboard', label: 'Dashboard' },
    { path: '/customers', label: 'Customers' },
    { path: '/claims', label: 'Claims' },
    { path: '/context', label: 'Context sharing' },
    { path: '/auth', label: 'Auth flows' },
  ];

  protected switchMode(mode: AssistantMode): void {
    switchAssistantMode(mode);
  }
}
