import {
  EnvironmentProviders,
  InjectionToken,
  makeEnvironmentProviders,
  Provider,
  Signal,
} from '@angular/core';

import { AssistantHostAuth } from 'assistant-contract';

export type AssistantIntegration =
  | {
      /** Assistant runs as a separate document in an iframe, communication via `postMessage`. */
      mode: 'iframe';
      url: string;
    }
  | {
      /** Assistant bundle is lazy loaded as an ES module which registers a custom element. */
      mode: 'web-component';
      scriptUrl: string;
    };

export interface AssistantConfig {
  host: {
    name: string;
    version: string;
    environment: string;
  };
  integration: AssistantIntegration;
  /**
   * When to start loading the assistant.
   * - `open` (default): on first open of the overlay
   * - `intent`: when the user hovers / focuses the bubble
   * - `idle`: when the browser becomes idle after the host has rendered
   */
  preload?: 'open' | 'intent' | 'idle';
  /**
   * Host authentication state shared with the assistant, runs in an injection context.
   * In iframe mode only the user hints are posted, the access token never leaves the host document.
   */
  auth?: () => Signal<AssistantHostAuth | null>;
}

export const ASSISTANT_CONFIG = new InjectionToken<AssistantConfig>('ASSISTANT_CONFIG');

export const ASSISTANT_HOST_AUTH = new InjectionToken<Signal<AssistantHostAuth | null>>(
  'ASSISTANT_HOST_AUTH',
);

export function provideAssistant(config: AssistantConfig): EnvironmentProviders {
  const providers: Provider[] = [{ provide: ASSISTANT_CONFIG, useValue: config }];
  if (config.auth) providers.push({ provide: ASSISTANT_HOST_AUTH, useFactory: config.auth });
  return makeEnvironmentProviders(providers);
}
