import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  LOCALE_ID,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

import { AssistantContext, AssistantRouteInfo } from 'assistant-contract';

import { ASSISTANT_CONFIG } from './assistant-config';

/** Route `data.assistant` shape that features can declare statically. */
export interface AssistantRouteData {
  feature?: string;
  context?: Record<string, unknown>;
}

@Injectable({ providedIn: 'root' })
export class AssistantContextService {
  readonly #config = inject(ASSISTANT_CONFIG);
  readonly #router = inject(Router);
  readonly #locale = inject(LOCALE_ID);

  readonly #contributions = signal(new Map<symbol, () => Record<string, unknown>>());
  #revision = 0;

  readonly #route = toSignal(
    this.#router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.#readRoute()),
    ),
    { initialValue: this.#readRoute() },
  );

  readonly context = computed<AssistantContext>(() => {
    const { info, staticContext } = this.#route();
    const feature: Record<string, unknown> = { ...staticContext };
    for (const contribution of this.#contributions().values()) {
      Object.assign(feature, contribution());
    }
    return {
      host: {
        name: this.#config.host.name,
        version: this.#config.host.version,
        environment: this.#config.host.environment,
        origin: globalThis.location?.origin ?? '',
        locale: this.#locale,
      },
      route: info,
      feature,
      revision: untracked(() => ++this.#revision),
    };
  });

  /** Registers a (reactive) feature context contribution, returns a function to remove it. */
  contribute(factory: () => Record<string, unknown>): () => void {
    const key = Symbol('assistant-feature-context');
    this.#contributions.update((map) => new Map(map).set(key, factory));
    return () =>
      this.#contributions.update((map) => {
        const next = new Map(map);
        next.delete(key);
        return next;
      });
  }

  #readRoute(): { info: AssistantRouteInfo; staticContext: Record<string, unknown> } {
    let snapshot: ActivatedRouteSnapshot = this.#router.routerState.snapshot.root;
    const segments: string[] = [];
    let params: Record<string, string> = {};
    let assistantData: AssistantRouteData = {};
    while (snapshot.firstChild) {
      snapshot = snapshot.firstChild;
      if (snapshot.routeConfig?.path) segments.push(snapshot.routeConfig.path);
      params = { ...params, ...snapshot.params };
      const data = snapshot.data['assistant'] as AssistantRouteData | undefined;
      if (data) assistantData = { ...assistantData, ...data };
    }
    return {
      info: {
        url: this.#router.url,
        pattern: segments.join('/'),
        title: snapshot.title,
        params,
        queryParams: { ...snapshot.queryParams },
        feature: assistantData.feature,
      },
      staticContext: assistantData.context ?? {},
    };
  }
}

/**
 * Contributes feature specific (reactive) context to the assistant for the
 * lifetime of the calling component / directive / service.
 *
 * ```ts
 * export class CustomerDetail {
 *   customer = input.required<Customer>();
 *   constructor() {
 *     assistantFeatureContext(() => ({ customer: this.customer() }));
 *   }
 * }
 * ```
 */
export function assistantFeatureContext(factory: () => Record<string, unknown>): void {
  const remove = inject(AssistantContextService).contribute(factory);
  inject(DestroyRef).onDestroy(remove);
}

