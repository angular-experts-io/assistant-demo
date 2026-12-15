import { AssistantIntegration } from 'assistant-launcher';

export type AssistantMode = AssistantIntegration['mode'];

const STORAGE_KEY = 'assistant-mode';

/** Demo only: lets us switch integration style at runtime via `?assistant=` or the header toggle. */
export function readAssistantMode(): AssistantMode {
  const fromUrl = new URLSearchParams(location.search).get('assistant');
  // persisted, the query param does not survive the sign in redirect
  if (fromUrl) localStorage.setItem(STORAGE_KEY, fromUrl);
  const mode = fromUrl ?? localStorage.getItem(STORAGE_KEY);
  return mode === 'web-component' ? 'web-component' : 'iframe';
}

export function switchAssistantMode(mode: AssistantMode): void {
  localStorage.setItem(STORAGE_KEY, mode);
  location.reload();
}

export function assistantIntegration(mode: AssistantMode): AssistantIntegration {
  return mode === 'iframe'
    ? { mode, url: 'http://localhost:4445/' }
    : { mode, scriptUrl: 'http://localhost:4446/main.js' };
}
