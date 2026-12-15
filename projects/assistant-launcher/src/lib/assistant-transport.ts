import {
  ASSISTANT_ELEMENT_EVENT,
  ASSISTANT_ELEMENT_TAG,
  ASSISTANT_MODE_PARAM,
  AssistantMode,
  AssistantToHostMessage,
  HostToAssistantMessage,
  isAssistantMessage,
} from 'assistant-contract';

import { AssistantIntegration } from './assistant-config';

/** The launcher always embeds, so the assistant runs as a single thread assistant, never as the harness. */
const EMBEDDED_MODE: AssistantMode = 'assistant';

/** Abstraction over how the assistant is loaded and how we talk to it. */
export interface AssistantTransport {
  /** Loads + renders the assistant into the given (possibly hidden) container, idempotent. */
  mount(container: HTMLElement): Promise<void>;
  send(message: HostToAssistantMessage): void;
  /** Reloads the assistant (iframe only, a custom element can not be redefined). */
  reload(): void;
  destroy(): void;
}

export type AssistantMessageHandler = (message: AssistantToHostMessage) => void;

export function createAssistantTransport(
  integration: AssistantIntegration,
  onMessage: AssistantMessageHandler,
): AssistantTransport {
  return integration.mode === 'iframe'
    ? new IframeTransport(integration.url, onMessage)
    : new WebComponentTransport(integration.scriptUrl, onMessage);
}

/**
 * Iframe: full isolation (JS realm, CSS, globals, Angular runtime, auth storage),
 * communication strictly via structured-clone `postMessage` with origin checks.
 */
class IframeTransport implements AssistantTransport {
  readonly #origin: string;
  #iframe?: HTMLIFrameElement;
  #ready = false;
  #pending = new Map<HostToAssistantMessage['type'], HostToAssistantMessage>();

  readonly #listener = (event: MessageEvent) => {
    if (event.origin !== this.#origin || event.source !== this.#iframe?.contentWindow) return;
    if (!isAssistantMessage<AssistantToHostMessage>(event.data)) return;
    if (event.data.type === 'ready') {
      this.#ready = true;
      this.#pending.forEach((message) => this.#post(message));
      this.#pending.clear();
    }
    this.onMessage(event.data);
  };

  readonly #url: string;

  constructor(
    url: string,
    private readonly onMessage: AssistantMessageHandler,
  ) {
    const launchUrl = new URL(url, location.href);
    launchUrl.searchParams.set(ASSISTANT_MODE_PARAM, EMBEDDED_MODE);
    this.#url = launchUrl.href;
    this.#origin = launchUrl.origin;
    window.addEventListener('message', this.#listener);
  }

  mount(container: HTMLElement): Promise<void> {
    // never move a mounted iframe in the DOM, that would reload the assistant
    if (!this.#iframe) {
      this.#iframe = this.#createIframe();
      container.appendChild(this.#iframe);
    }
    return Promise.resolve();
  }

  send(message: HostToAssistantMessage): void {
    if (message.type === 'auth') {
      // tokens never cross the iframe boundary, the assistant signs in with its own client
      message = { ...message, auth: { user: message.auth.user } };
    }
    if (this.#ready) this.#post(message);
    else this.#pending.set(message.type, message); // keep only latest per type
  }

  reload(): void {
    if (this.#iframe) this.#iframe.src = this.#url;
  }

  destroy(): void {
    window.removeEventListener('message', this.#listener);
    this.#iframe?.remove();
  }

  #post(message: HostToAssistantMessage) {
    this.#iframe?.contentWindow?.postMessage(message, this.#origin);
  }

  #createIframe(): HTMLIFrameElement {
    const iframe = document.createElement('iframe');
    iframe.src = this.#url;
    iframe.title = 'Assistant';
    iframe.allow = 'clipboard-write';
    iframe.style.cssText = 'border:0;width:100%;height:100%;display:block';
    return iframe;
  }
}

type AssistantElement = HTMLElement & {
  context?: unknown;
  open?: boolean;
  auth?: unknown;
  mode?: AssistantMode;
};

/**
 * Web component: assistant bundle (separate Angular app built with Angular Elements)
 * is loaded as an ES module from its own origin and registers `<demo-assistant>`.
 * Shares JS realm / DOM with the host (Shadow DOM for CSS isolation).
 */
class WebComponentTransport implements AssistantTransport {
  static #loading?: Promise<void>;
  #element?: AssistantElement;

  readonly #listener = (event: Event) => {
    const detail = (event as CustomEvent).detail;
    if (isAssistantMessage<AssistantToHostMessage>(detail)) this.onMessage(detail);
  };

  constructor(
    private readonly scriptUrl: string,
    private readonly onMessage: AssistantMessageHandler,
  ) {}

  mount(container: HTMLElement): Promise<void> {
    if (this.#element) return this.#load();
    this.#element = document.createElement(ASSISTANT_ELEMENT_TAG) as AssistantElement;
    this.#element.mode = EMBEDDED_MODE;
    this.#element.addEventListener(ASSISTANT_ELEMENT_EVENT, this.#listener);
    // the element can be attached before its definition is loaded, it upgrades once defined
    container.appendChild(this.#element);
    return this.#load();
  }

  send(message: HostToAssistantMessage): void {
    if (!this.#element) return;
    // properties set before the element is upgraded are picked up by Angular Elements on upgrade
    if (message.type === 'context') this.#element.context = message.context;
    if (message.type === 'visibility') this.#element.open = message.open;
    if (message.type === 'auth') this.#element.auth = message.auth;
  }

  reload(): void {}

  destroy(): void {
    this.#element?.removeEventListener(ASSISTANT_ELEMENT_EVENT, this.#listener);
    this.#element?.remove();
  }

  #load(): Promise<void> {
    if (customElements.get(ASSISTANT_ELEMENT_TAG)) return Promise.resolve();
    // the custom element registry is global, so load the bundle at most once per page
    WebComponentTransport.#loading ??= new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = this.scriptUrl;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        WebComponentTransport.#loading = undefined; // allow retry
        reject(new Error(`Failed to load assistant from ${this.scriptUrl}`));
      };
      document.head.appendChild(script);
    }).then(() => customElements.whenDefined(ASSISTANT_ELEMENT_TAG).then(() => undefined));
    return WebComponentTransport.#loading;
  }
}
