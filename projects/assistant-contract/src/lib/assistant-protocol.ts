import { AssistantHostAuth } from './assistant-auth';
import { AssistantContext } from './assistant-context';

/**
 * Message protocol between host (launcher) and assistant.
 *
 * Used as `postMessage` payloads in iframe mode and as `CustomEvent` details
 * in web component mode, so both integration styles share one contract.
 */
export const ASSISTANT_PROTOCOL = 'assistant-protocol/v1';

/**
 * How the assistant is launched, passed like the context (iframe URL `?mode=`, element `mode` property):
 * - `assistant`: embedded in a host, single thread that follows the host page context
 * - `harness`: standalone in its own tab, multiple threads, no host and no context
 */
export type AssistantMode = 'assistant' | 'harness';

/** Query param carrying the {@link AssistantMode} for the iframe / standalone entry point. */
export const ASSISTANT_MODE_PARAM = 'mode';

/** Name of the custom element the assistant registers in web component mode. */
export const ASSISTANT_ELEMENT_TAG = 'demo-assistant';

/** Name of the DOM event the assistant custom element dispatches. */
export const ASSISTANT_ELEMENT_EVENT = 'assistant-message';

export type HostToAssistantMessage =
  | { protocol: typeof ASSISTANT_PROTOCOL; type: 'context'; context: AssistantContext }
  | { protocol: typeof ASSISTANT_PROTOCOL; type: 'visibility'; open: boolean }
  | { protocol: typeof ASSISTANT_PROTOCOL; type: 'auth'; auth: AssistantHostAuth };

export type AssistantToHostMessage =
  | { protocol: typeof ASSISTANT_PROTOCOL; type: 'ready' }
  | { protocol: typeof ASSISTANT_PROTOCOL; type: 'close' }
  | { protocol: typeof ASSISTANT_PROTOCOL; type: 'navigate'; url: string };

export function isAssistantMessage<T extends { protocol: string }>(data: unknown): data is T {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { protocol?: unknown }).protocol === ASSISTANT_PROTOCOL
  );
}
