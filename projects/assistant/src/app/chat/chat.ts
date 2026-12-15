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

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { firstValueFrom } from 'rxjs';

import { ASSISTANT_PROTOCOL } from 'assistant-contract';

import { AssistantAuth, BackendCheck } from '../auth/assistant-auth';
import { AuthPanel } from '../auth/auth-panel';
import { HostBridge } from '../host-bridge/host-bridge';
import { mockReply, suggestions } from './mock-responder';

interface ChatEntry {
  role: 'user' | 'assistant' | 'context';
  text: string;
  check?: BackendCheck;
}

const CHAT_API = 'http://localhost:4448/api/assistant/chat';
const STORAGE_KEY = 'assistant-chat';
const WELCOME: ChatEntry = { role: 'assistant', text: 'Hi! I know which page you are on. How can I help?' };

@Component({
  selector: 'app-chat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuthPanel, MatButtonModule, MatFormFieldModule, MatInputModule],
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class Chat {
  readonly #bridge = inject(HostBridge);
  readonly #http = inject(HttpClient);
  protected readonly auth = inject(AssistantAuth);
  protected readonly context = this.#bridge.context;
  protected readonly suggestions = computed(() => suggestions(this.context()));
  /** Kept in sessionStorage, the iframe document reloads during silent sign in. */
  protected readonly entries = signal<ChatEntry[]>(readStoredEntries());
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
    effect(() => sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.entries())));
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
    this.#append({ role: 'user', text });
    const reply = mockReply(text, this.context());
    void this.#verifyWithBackend(text).then((check) => {
      this.auth.lastBackendCheck.set(check);
      this.#append({
        role: 'assistant',
        text: check.accepted ? reply.text : 'I can not answer, my backend rejected the request.',
        check,
      });
      if (check.accepted && reply.navigateTo) {
        this.#bridge.send({ protocol: ASSISTANT_PROTOCOL, type: 'navigate', url: reply.navigateTo });
      }
    });
  }

  protected clear(): void {
    this.entries.set([WELCOME]);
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

  #append(entry: ChatEntry): void {
    this.entries.update((entries) => [...entries, entry].slice(-80));
  }
}

function readStoredEntries(): ChatEntry[] {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as ChatEntry[] | null;
    return stored?.length ? stored : [WELCOME];
  } catch {
    return [WELCOME];
  }
}
