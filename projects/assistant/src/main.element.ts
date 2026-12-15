import { APP_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { createApplication } from '@angular/platform-browser';
import { createCustomElement } from '@angular/elements';

import { ASSISTANT_ELEMENT_TAG } from 'assistant-contract';

import { AssistantElement } from './app/assistant-element';

createApplication({
  providers: [
    provideBrowserGlobalErrorListeners(),
    // separate injector: host interceptors don't apply, the assistant attaches the token itself
    provideHttpClient(),
    // avoid style / id clashes with the host Angular app living in the same document
    { provide: APP_ID, useValue: 'assistant' },
  ],
})
  .then((app) => {
    if (!customElements.get(ASSISTANT_ELEMENT_TAG)) {
      const element = createCustomElement(AssistantElement, { injector: app.injector });
      customElements.define(ASSISTANT_ELEMENT_TAG, element);
    }
  })
  .catch((err) => console.error(err));
