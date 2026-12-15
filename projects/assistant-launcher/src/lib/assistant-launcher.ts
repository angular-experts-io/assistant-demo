import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { ASSISTANT_PROTOCOL, AssistantToHostMessage } from 'assistant-contract';

import { ASSISTANT_CONFIG, ASSISTANT_HOST_AUTH } from './assistant-config';
import { AssistantContextService } from './assistant-context.service';
import { AssistantTransport, createAssistantTransport } from './assistant-transport';

type AssistantStatus = 'idle' | 'loading' | 'ready' | 'error';

@Component({
  selector: 'asl-assistant-launcher',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatProgressBarModule],
  host: { '(document:keydown.escape)': 'close()' },
  template: `
    <section
      class="overlay"
      role="dialog"
      aria-label="Assistant"
      [class.open]="open()"
      [attr.aria-hidden]="!open()"
      [attr.inert]="open() ? null : ''"
    >
      <header>
        <span class="title">Assistant</span>
        <span class="mode">{{ config.integration.mode }}</span>
        <span class="spacer"></span>
        @if (config.integration.mode === 'iframe') {
          <button mat-icon-button type="button" aria-label="Reload assistant" (click)="reload()">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 20q-3.35 0-5.67-2.33T4 12q0-3.35 2.33-5.67T12 4q1.73 0 3.3.71T18 6.75V4h2v7h-7V9h4.2q-.8-1.4-2.19-2.2T12 6Q9.5 6 7.75 7.75T6 12q0 2.5 1.75 4.25T12 18q1.93 0 3.47-1.1T17.6 14h2.1q-.7 2.65-2.85 4.33T12 20Z" />
            </svg>
          </button>
        }
        <button mat-icon-button type="button" aria-label="Close assistant" (click)="close()">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.4 19 5 17.6 10.6 12 5 6.4 6.4 5l5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6Z" />
          </svg>
        </button>
      </header>
      @if (status() === 'loading') {
        <mat-progress-bar mode="indeterminate" />
      } @else if (status() === 'error') {
        <p class="error" role="alert">
          Assistant is currently unavailable.
          <button mat-button type="button" (click)="retry()">Retry</button>
        </p>
      }
      <div #chatHost class="chat-host"></div>
    </section>

    <button
      mat-fab
      type="button"
      class="bubble"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="open() ? 'Close assistant' : 'Open assistant'"
      (click)="toggle()"
      (pointerenter)="onIntent()"
      (focus)="onIntent()"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        @if (open()) {
          <path d="M6.4 19 5 17.6 10.6 12 5 6.4 6.4 5l5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6Z" />
        } @else {
          <path
            d="M2 22V4q0-.8.6-1.4T4 2h16q.8 0 1.4.6T22 4v12q0 .8-.6 1.4T20 18H6Zm4-8h8v-2H6Zm0-3h12V9H6Zm0-3h12V6H6Z"
          />
        }
      </svg>
    </button>
  `,
  styles: `
    :host {
      position: fixed;
      right: 1.5rem;
      bottom: 1.5rem;
      z-index: 1000;
    }
    svg {
      width: 24px;
      height: 24px;
      fill: currentColor;
    }
    .bubble {
      --mat-fab-container-color: var(--mat-sys-primary);
      --mat-fab-foreground-color: var(--mat-sys-on-primary);
    }
    .overlay {
      position: absolute;
      right: 0;
      bottom: 4.75rem;
      width: min(420px, calc(100vw - 3rem));
      height: min(640px, calc(100vh - 8rem));
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: var(--mat-sys-corner-large);
      background: var(--mat-sys-surface);
      box-shadow: var(--mat-sys-level3);
      transform-origin: bottom right;
      /* hidden but kept rendered, so the loaded assistant keeps its state */
      visibility: hidden;
      opacity: 0;
      transform: translateY(1rem) scale(0.98);
      transition:
        opacity 150ms ease,
        transform 150ms ease,
        visibility 0s 150ms;
    }
    .overlay.open {
      visibility: visible;
      opacity: 1;
      transform: none;
      transition:
        opacity 150ms ease,
        transform 150ms ease;
    }
    header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 0.5rem 0.5rem 1.25rem;
      color: var(--mat-sys-on-primary);
      background: var(--mat-sys-primary);
      --mat-icon-button-icon-color: var(--mat-sys-on-primary);
    }
    .title {
      font: var(--mat-sys-title-large);
      font-weight: 800;
      letter-spacing: -0.03em;
    }
    .mode {
      font: var(--mat-sys-label-small);
      padding: 0.15rem 0.6rem;
      border-radius: 1rem;
      background: rgb(255 255 255 / 0.18);
    }
    .spacer {
      flex: 1;
    }
    .error {
      margin: 1rem;
      color: var(--mat-sys-error);
    }
    .chat-host {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }
    .chat-host > * {
      flex: 1;
      min-height: 0;
    }
  `,
})
export class AssistantLauncher {
  protected readonly config = inject(ASSISTANT_CONFIG);
  readonly #context = inject(AssistantContextService);
  readonly #router = inject(Router);
  readonly #auth = inject(ASSISTANT_HOST_AUTH, { optional: true });

  protected readonly open = signal(false);
  protected readonly status = signal<AssistantStatus>('idle');
  private readonly chatHost = viewChild.required<ElementRef<HTMLElement>>('chatHost');

  #transport?: AssistantTransport;

  constructor() {
    // push context (initial + on every route / feature change) once the assistant is loaded
    effect(() => {
      const context = this.#context.context();
      this.#transport?.send({ protocol: ASSISTANT_PROTOCOL, type: 'context', context });
    });
    effect(() => {
      const auth = this.#auth?.();
      if (auth) this.#transport?.send({ protocol: ASSISTANT_PROTOCOL, type: 'auth', auth });
    });
    effect(() => {
      const open = this.open();
      this.#transport?.send({ protocol: ASSISTANT_PROTOCOL, type: 'visibility', open });
    });

    const destroyRef = inject(DestroyRef);
    if (this.config.preload === 'idle') {
      afterNextRender(() => {
        const handle = requestIdleCallback(() => this.#load());
        destroyRef.onDestroy(() => cancelIdleCallback(handle));
      });
    }
    destroyRef.onDestroy(() => this.#transport?.destroy());
  }

  toggle(): void {
    if (this.open()) this.close();
    else this.show();
  }

  show(): void {
    this.#load();
    this.open.set(true);
  }

  close(): void {
    this.open.set(false);
  }

  protected reload(): void {
    this.status.set('loading');
    this.#transport?.reload();
  }

  protected retry(): void {
    this.#load();
  }

  protected onIntent(): void {
    if (this.config.preload === 'intent') this.#load();
  }

  #load(): void {
    if (this.status() === 'loading' || this.status() === 'ready') return;
    this.status.set('loading');
    this.#transport ??= createAssistantTransport(this.config.integration, (message) =>
      this.#onMessage(message),
    );
    this.#transport.mount(this.chatHost().nativeElement).then(
      () => this.#sendCurrentState(),
      (error: unknown) => {
        console.error(error);
        this.status.set('error');
      },
    );
  }

  #sendCurrentState(): void {
    const context = this.#context.context();
    this.#transport?.send({ protocol: ASSISTANT_PROTOCOL, type: 'context', context });
    this.#transport?.send({ protocol: ASSISTANT_PROTOCOL, type: 'visibility', open: this.open() });
    const auth = this.#auth?.();
    if (auth) this.#transport?.send({ protocol: ASSISTANT_PROTOCOL, type: 'auth', auth });
  }

  #onMessage(message: AssistantToHostMessage): void {
    switch (message.type) {
      case 'ready':
        this.status.set('ready');
        this.#sendCurrentState();
        break;
      case 'close':
        this.close();
        break;
      case 'navigate':
        // only allow in-app navigation requested by the assistant
        if (message.url.startsWith('/')) void this.#router.navigateByUrl(message.url);
        break;
    }
  }
}
