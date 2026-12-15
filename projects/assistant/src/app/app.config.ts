import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, withDisabledInitialNavigation } from '@angular/router';

import { provideOwnClientAuth } from './auth/own-client-auth';
import { HostBridge, StandaloneHostBridge } from './host-bridge/host-bridge';
import { ALLOWED_HOST_ORIGINS, IframeHostBridge } from './host-bridge/iframe-host-bridge';

const embeddedInIframe = window.parent !== window;

/** Iframe (or standalone) entry point configuration. */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // no routes, the OIDC library only needs a Router instance
    provideRouter([], withDisabledInitialNavigation()),
    provideHttpClient(),
    { provide: ALLOWED_HOST_ORIGINS, useValue: ['http://localhost:4444'] },
    { provide: HostBridge, useClass: embeddedInIframe ? IframeHostBridge : StandaloneHostBridge },
    provideOwnClientAuth(),
  ],
};
