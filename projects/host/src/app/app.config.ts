import { ApplicationConfig, inject, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { authInterceptor } from 'angular-auth-oidc-client';

import { provideAssistant } from 'assistant-launcher';

import { routes } from './app.routes';
import { assistantIntegration, readAssistantMode } from './assistant-integration';
import { HostAuth } from './auth/host-auth';
import { provideHostAuth } from './auth/host-auth.config';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor()])),
    provideHostAuth(),
    provideAssistant({
      host: { name: 'demo-host', version: '1.4.2', environment: 'local' },
      integration: assistantIntegration(readAssistantMode()),
      preload: 'open',
      auth: () => inject(HostAuth).assistantAuth,
    }),
  ],
};
