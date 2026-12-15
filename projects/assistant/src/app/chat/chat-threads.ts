import { computed, effect, signal } from '@angular/core';

import { BackendCheck } from '../auth/assistant-auth';

export interface ChatEntry {
  role: 'user' | 'assistant' | 'context';
  text: string;
  check?: BackendCheck;
}

export interface ChatThread {
  id: string;
  title: string;
  entries: ChatEntry[];
  updatedAt: number;
}

interface StoredThreads {
  threads: ChatThread[];
  activeId: string;
}

const NEW_THREAD_TITLE = 'New chat';

/**
 * Same chat, two storage modes:
 * embedded (iframe / web component) keeps a single thread bound to the host page session in `sessionStorage`
 * (the iframe document reloads during silent sign in), the standalone harness keeps multiple threads in `localStorage`.
 */
export class ChatThreads {
  readonly #storage: Storage;
  readonly #key: string;
  readonly #state = signal<StoredThreads>({ threads: [], activeId: '' });

  readonly threads = computed(() => [...this.#state().threads].sort((a, b) => b.updatedAt - a.updatedAt));
  readonly activeId = computed(() => this.#state().activeId);
  readonly entries = computed(() => this.#active()?.entries ?? []);
  readonly #active = computed(() => this.#state().threads.find(({ id }) => id === this.#state().activeId));

  constructor(
    readonly multiple: boolean,
    readonly welcome: ChatEntry,
  ) {
    this.#storage = multiple ? localStorage : sessionStorage;
    this.#key = multiple ? 'assistant-threads' : 'assistant-chat';
    this.#state.set(this.#read());
    effect(() => this.#storage.setItem(this.#key, JSON.stringify(this.#state())));
  }

  create(): void {
    const thread = newThread(this.welcome);
    this.#state.update(({ threads }) => ({
      // a single, untouched new thread is enough
      threads: [thread, ...threads.filter((existing) => existing.entries.some(({ role }) => role === 'user'))],
      activeId: thread.id,
    }));
  }

  select(id: string): void {
    this.#state.update((state) => ({ ...state, activeId: id }));
  }

  remove(id: string): void {
    const threads = this.#state().threads.filter((thread) => thread.id !== id);
    if (!threads.length) return this.#state.set(initial(this.welcome));
    const activeId = this.activeId() === id ? [...threads].sort((a, b) => b.updatedAt - a.updatedAt)[0].id : this.activeId();
    this.#state.set({ threads, activeId });
  }

  /** Appends to the active thread, or to `threadId` (async replies stay in the thread they were asked in). */
  append(entry: ChatEntry, threadId = this.activeId()): void {
    this.#state.update((state) => ({
      ...state,
      threads: state.threads.map((thread) =>
        thread.id !== threadId
          ? thread
          : {
              ...thread,
              title: thread.title === NEW_THREAD_TITLE && entry.role === 'user' ? titleOf(entry.text) : thread.title,
              entries: [...thread.entries, entry].slice(-80),
              updatedAt: entry.role === 'context' ? thread.updatedAt : Date.now(),
            },
      ),
    }));
  }

  #read(): StoredThreads {
    try {
      const stored = JSON.parse(this.#storage.getItem(this.#key) ?? 'null') as StoredThreads | null;
      if (stored?.threads?.some(({ id }) => id === stored.activeId)) return stored;
    } catch {
      // corrupt or old format, start fresh
    }
    return initial(this.welcome);
  }
}

function initial(welcome: ChatEntry): StoredThreads {
  const thread = newThread(welcome);
  return { threads: [thread], activeId: thread.id };
}

function newThread(welcome: ChatEntry): ChatThread {
  return { id: crypto.randomUUID(), title: NEW_THREAD_TITLE, entries: [welcome], updatedAt: Date.now() };
}

function titleOf(text: string): string {
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
}
