import { effect, inject, Injectable, untracked } from '@angular/core';

import { HostBridge } from '../host-bridge/host-bridge';
import { AssistantAuth } from './assistant-auth';

/**
 * Web component flow: the assistant has no OIDC client of its own, it uses whatever access token
 * the host pushes via the `auth` element property (re-sent after every host renewal).
 */
@Injectable()
export class HostTokenAuth extends AssistantAuth {
  readonly flow = 'host-token' as const;
  readonly clientId = 'none (uses the demo-host token)';
  readonly title = 'Web component · host token';
  readonly description =
    'Runs inside the host document. The host sets its own access token as element property and re-sends it after every renewal. No redirects, no own client, but the assistant backend has to trust tokens issued to the host client.';
  readonly actions = [];

  constructor() {
    super();
    const bridge = inject(HostBridge);
    let previous: string | null = null;
    effect(() => {
      const auth = bridge.hostAuth();
      untracked(() => {
        if (!auth) return this.status.set('waiting-for-host');
        if (!auth.user || !auth.accessToken) {
          previous = null;
          this.token.set(null);
          this.status.set('login-required');
          return this.addLog('Host has no signed in user, no token to use', 'warn');
        }
        if (auth.accessToken === previous) return;
        if (previous) this.renewals.update((count) => count + 1);
        this.addLog(
          previous
            ? 'Host pushed its renewed access token'
            : `Received host access token for ${auth.user.name ?? auth.user.sub}`,
          'success',
        );
        previous = auth.accessToken;
        this.token.set(auth.accessToken);
        this.status.set('authenticated');
      });
    });
  }
}
