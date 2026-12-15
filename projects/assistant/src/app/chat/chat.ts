import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { firstValueFrom } from 'rxjs';

import { ASSISTANT_PROTOCOL } from 'assistant-contract';

import { AssistantAuth, BackendCheck } from '../auth/assistant-auth';
import { AuthPanel } from '../auth/auth-panel';
import { HostBridge } from '../host-bridge/host-bridge';
import { ChatEntry, ChatThreads } from './chat-threads';
import { mockReply, suggestions } from './mock-responder';

const CHAT_API = 'http://localhost:4448/api/assistant/chat';
const EMBEDDED_WELCOME: ChatEntry = { role: 'assistant', text: 'Hi! I know which page you are on. How can I help?' };
const HARNESS_WELCOME: ChatEntry = {
  role: 'assistant',
  text: 'Hi! This is a new thread in the standalone harness. There is no host page here, so I have no page context.',
};

@Component({
  selector: 'app-chat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuthPanel, DatePipe, MatButtonModule, MatFormFieldModule, MatInputModule],
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class Chat {
  readonly #bridge = inject(HostBridge);
  readonly #http = inject(HttpClient);
  protected readonly auth = inject(AssistantAuth);
  protected readonly context = this.#bridge.context;
  protected readonly suggestions = computed(() => suggestions(this.context()));
  /** Standalone harness: multiple threads. Embedded in a host: one thread that follows the host page. */
  protected readonly harness = this.#bridge.mode() === 'harness';
  protected readonly threads = new ChatThreads(this.harness, this.harness ? HARNESS_WELCOME : EMBEDDED_WELCOME);
  protected readonly entries = this.threads.entries;
  protected readonly draft = signal('');
  protected readonly tab = signal<'chat' | 'auth'>('chat');
  private readonly log = viewChild<ElementRef<HTMLElement>>('log');

  constructor() {
    // record route changes in the conversation, so the user sees what the assistant knows
    let lastUrl: string | undefined;
    effect(() => {
      const route = this.context()?.route;
      if (!route || route.url === lastUrl) return;
      lastUrl = route.url;
      const text = `${route.title ?? route.url} · ${route.url}`;
      untracked(() => {
        const previous = [...this.entries()].reverse().find((entry) => entry.role === 'context');
        if (previous?.text !== text) this.#append({ role: 'context', text });
      });
    });
    afterRenderEffect(() => {
      this.entries();
      const log = this.log()?.nativeElement;
      if (log) log.scrollTop = log.scrollHeight;
    });
  }

  protected ask(question = this.draft()): void {
    const text = question.trim();
    if (!text) return;
    this.draft.set('');
    const threadId = this.threads.activeId();
    this.#append({ role: 'user', text });
    const reply = mockReply(text, this.context());
    void this.#verifyWithBackend(text).then((check) => {
      this.auth.lastBackendCheck.set(check);
      this.#append(
        {
          role: 'assistant',
          text: check.accepted ? reply.text : 'I can not answer, my backend rejected the request.',
          check,
        },
        threadId,
      );
      if (check.accepted && reply.navigateTo) {
        this.#bridge.send({ protocol: ASSISTANT_PROTOCOL, type: 'navigate', url: reply.navigateTo });
      }
    });
  }

  async #verifyWithBackend(message: string): Promise<BackendCheck> {
    if (this.auth.status() === 'user-mismatch') {
      return { accepted: false, reason: 'Blocked in the assistant: its session belongs to another user than the host', time: Date.now() };
    }
    const token = this.auth.token();
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      const response = await firstValueFrom(
        this.#http.post<{ auth: BackendCheck }>(CHAT_API, { message, context: this.context() }, { headers }),
      );
      return { ...response.auth, time: Date.now() };
    } catch (error) {
      const body = (error as HttpErrorResponse).error as { auth?: BackendCheck } | null;
      return body?.auth
        ? { ...body.auth, time: Date.now() }
        : { accepted: false, reason: `Backend not reachable (${(error as HttpErrorResponse).status})`, time: Date.now() };
    }
  }

  #append(entry: ChatEntry, threadId?: string): void {
    this.threads.append(entry, threadId);
  }
}
