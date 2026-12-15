import { EnvironmentProviders, inject, makeEnvironmentProviders, provideAppInitializer } from '@angular/core';
import { AbstractSecurityStorage, LogLevel, OpenIdConfiguration, provideAuth } from 'angular-auth-oidc-client';

import { HostAuth } from './host-auth';
import { MemorySecurityStorage } from './memory-security-storage';

export const IDP_AUTHORITY = 'http://localhost:4447/realms/demo';
export const HOST_API = 'http://localhost:4448/api/host';

/** Mirrors a typical enterprise SPA setup: public client, code flow + PKCE, refresh token renewal. */
export const hostAuthConfig: OpenIdConfiguration = {
  authority: IDP_AUTHORITY,
  clientId: 'demo-host',
  redirectUrl: `${location.origin}/login-callback`,
  postLogoutRedirectUri: location.origin,
  scope: 'openid profile email',
  responseType: 'code',
  silentRenew: true,
  useRefreshToken: true,
  renewTimeBeforeTokenExpiresInSeconds: 30,
  startCheckSession: false,
  ignoreNonceAfterRefresh: true,
  triggerAuthorizationResultEvent: true,
  // the IdP issues refresh tokens bound to the SSO session without offline_access
  disableRefreshTokenOfflineAccessScopeWarning: true,
  secureRoutes: [HOST_API],
  logLevel: LogLevel.Warn,
};

export function provideHostAuth(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAuth({ config: hostAuthConfig }),
    { provide: AbstractSecurityStorage, useExisting: MemorySecurityStorage },
    provideAppInitializer(() => inject(HostAuth).init()),
  ]);
}
