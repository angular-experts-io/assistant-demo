import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { AssistantContextService, assistantFeatureContext } from 'assistant-launcher';

import { readAssistantMode } from '../../assistant-integration';

@Component({
  selector: 'app-context-sharing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [JsonPipe, MatButtonToggleModule, MatCardModule, MatFormFieldModule, MatInputModule],
  templateUrl: './context-sharing.html',
  styleUrl: './context-sharing.scss',
})
export default class ContextSharing {
  protected readonly context = inject(AssistantContextService).context;
  protected readonly mode = readAssistantMode();

  protected readonly note = signal('');
  protected readonly priority = signal<'low' | 'normal' | 'high'>('normal');

  protected readonly snippets = {
    contract: `export interface AssistantContext {
  host: AssistantHostInfo;      // name, version, origin, locale, environment
  route: AssistantRouteInfo;    // url, pattern, title, params, queryParams, feature
  feature: Record<string, unknown>; // page specific business data
  revision: number;             // monotonic, lets the assistant drop stale updates
}`,
    mode: `// launch input, known before any context: iframe ?mode=, element .mode
export type AssistantMode =
  | 'assistant'  // embedded in a host: single thread, follows the host page context
  | 'harness';   // standalone tab: multiple threads, no host, no context

// launcher (always embedded)       → http://localhost:4445/?mode=assistant  |  element.mode = 'assistant'
// host toolbar "open harness ↗" link → http://localhost:4445/?mode=harness`,
    host: `provideAssistant({
  host: { name: 'demo-host', version: '1.4.2', environment: 'local' },
  integration: assistantIntegration(readAssistantMode()),
  preload: 'open',
  auth: () => inject(HostAuth).assistantAuth,
});`,
    route: `{
  path: 'claims',
  title: 'Claims',
  data: { assistant: { feature: 'claims', context: { team: 'claims-handling-bern' } } },
  loadComponent: () => import('./features/claims/claims'),
}`,
    feature: `export default class CustomerDetail {
  readonly id = input.required<string>();
  protected readonly customer = computed(() => this.#data.customer(this.id()));

  constructor() {
    // reactive, removed automatically when the component is destroyed
    assistantFeatureContext(() => ({ customer: this.customer() ?? null }));
  }
}`,
    service: `readonly context = computed<AssistantContext>(() => {
  const { info, staticContext } = this.#route();      // NavigationEnd → route snapshot
  const feature = { ...staticContext };               // data.assistant.context
  for (const contribution of this.#contributions().values()) {
    Object.assign(feature, contribution());           // assistantFeatureContext(...)
  }
  return { host, route: info, feature, revision: untracked(() => ++this.#revision) };
});`,
    launcher: `// assistant-launcher.ts: push on every change, once the assistant is loaded
effect(() => {
  const context = this.#context.context();
  this.#transport?.send({ protocol: ASSISTANT_PROTOCOL, type: 'context', context });
});`,
    transports: `// iframe: structured clone over postMessage, queued until 'ready' (latest per type)
this.#iframe.contentWindow.postMessage(message, this.#origin);

// web component: plain element property, picked up by an Angular Elements input
this.#element.context = message.context;`,
    assistant: `protected receiveContext(context: AssistantContext): void {
  // drop stale / out of order updates
  const current = this.#context();
  if (current && current.revision >= context.revision) return;
  this.#context.set(context);
}`,
  };

  constructor() {
    assistantFeatureContext(() => ({
      demo: { note: this.note() || null, priority: this.priority() },
    }));
  }
}
