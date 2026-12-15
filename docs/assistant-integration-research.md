# Assistant integration research

The goal is to embed an independently built and deployed Angular **assistant** (a separate app in the same
Angular CLI workspace, served from its own URL) into authenticated host SPAs. It should:

- be lazy loaded behind a launcher (bubble + overlay + chat host) shipped as a small library
- receive technical context (host name, version, …) and per-route / per-feature context on route change
- authenticate the **same user** as the host, but **independently** and as decoupled as possible

The demo in this repo implements both integration styles behind a single launcher API
(`provideAssistant({ integration: { mode: 'iframe' | 'web-component' } })`) and one message protocol
(`assistant-contract`), so they can be compared side by side.

---

## 1. Iframe vs web component

| Concern | Iframe (`assistant` :4445) | Web component (`<demo-assistant>` from :4446/main.js) |
| --- | --- | --- |
| Runtime isolation | Full: own document, JS realm, globals, Angular runtime, zone or zoneless setup, polyfills | Shared `window`, `document`, global `customElements` registry, `fetch` / `XMLHttpRequest` patches |
| Angular version independence | Full, any version or framework | Works (separate bundle, separate platform), but two Angular runtimes in one document. Setting `APP_ID` is required, and zone.js is problematic (mixed zone + zoneless). The demo is zoneless on both sides. |
| Bundle | Assistant ships everything | Assistant ships everything too (no sharing without Module Federation, which reintroduces version coupling) |
| CSS isolation | Full | Shadow DOM (`ViewEncapsulation.ShadowDom`). Global styles do not apply, so the theme must be included on `:host`. `@font-face` does **not** work inside shadow roots, so fonts come from the host document. CDK overlays (menus, tooltips, dialogs) render into `document.body`, **outside** the shadow root, and are unstyled. |
| Layout / UX | Fixed rectangle. Content cannot escape it (fine for an overlay panel). Focus and keyboard handling cross a document boundary. | Can render anywhere, natural focus order, can size to its content |
| Communication | `postMessage` (structured clone, async). Must check `event.origin` and `event.source` on both sides. | Element properties in, DOM `CustomEvent`s out (sync, any JS object, including functions) |
| Loading | Create `<iframe src>` (lazy by nature). Preloading = mount into the hidden overlay. Never move a mounted iframe in the DOM, because that reloads it. | Inject `<script type="module" src=".../main.js">` once and await `customElements.whenDefined()`. Needs a **stable, unhashed entry URL** plus hashed chunks, `no-cache` on the entry and CORS headers. |
| Deployment / versioning | Assistant team deploys at will. The URL is the contract. | Also independent, but the entry file name, CORS and the shared-document constraints are part of the contract |
| Security | Strong boundary: host and assistant cannot read each other's DOM, storage or tokens. CSP `frame-ancestors` restricts who may embed the assistant (demo: `http://localhost:4444` only). | No boundary: assistant code runs with full host privileges and vice versa. XSS on either side compromises both, including tokens in memory. The host CSP must allow the assistant origin in `script-src` / `connect-src`. |
| Auth (see section 3) | Own origin enables its own OIDC client, redirect URI and storage. Silent SSO is possible via `prompt=none`. | Runs on the **host origin**. A redirect URI on the host origin and a full-page redirect would navigate the host away. Two OIDC clients in one document collide (this is why the shared auth library's `*webcomp` workaround exists). |
| Standalone use / testing | The same app can be opened directly (demo falls back to `StandaloneHostBridge`) | Needs a test page |

**Recommendation: iframe.** It is the only option that gives real independence (framework version,
deployment, CSS, globals, security boundary) and a clean auth story (own origin, own client). The
costs are a fixed rectangle and async messaging, and neither matters for a chat overlay. Use the
web component only when the assistant must integrate visually inline with host content, and when the
host and assistant are effectively released together (in which case a JSLib is simpler still).

### Lazy loading strategy (both modes, implemented in `assistant-launcher`)

- `preload: 'open' | 'intent' | 'idle'`. `intent` (hover/focus on the bubble) hides most of the
  bootstrap latency without loading the assistant for users who never use it.
- After loading, the assistant stays mounted inside the overlay. The overlay is hidden with
  `visibility` + `inert`, not removed from the DOM, so conversation state survives close/open.
- Web component: the bundle is loaded at most once per page (the custom element registry is global), and
  the loading promise is reset on failure so the user can retry.
- Iframe: `ready` handshake, plus coalesced messages (latest per type) until the assistant has bootstrapped.

### Context on route change

- Host side: `AssistantContextService.context` is a `computed` signal built from router state
  (`NavigationEnd`: URL, route pattern, params, title, `data.assistant.feature`), static
  `data.assistant.context` and reactive feature contributions (`assistantFeatureContext()`), which are
  removed automatically when the contributing component is destroyed.
- A `revision` counter makes it safe against reordering. The assistant drops stale revisions.
- Only **data** crosses the boundary (structured-clone safe). Treat everything received from the
  host as untrusted input on the assistant side (and vice versa, for example `navigate` is only accepted for
  in-app URLs).

---

## 2. How the organization's SPA auth works today (shared auth library)

The organization's shared Angular auth library works as follows:

- Library: **`angular-auth-oidc-client`**, set up by a `provideAppAuthentication()` helper,
  with `withAutoLogin()` as an app initializer.
- Default configuration:
  - authority `https://idp.organization.com/realms/main` (one per stage), scopes `openid profile email`
  - `responseType: 'code'`. **PKCE is enforced by the IdP**: an authorize request without
    `code_challenge_method` is rejected with `invalid_request`.
  - the client id comes from the app's technical id, so **each app is its own client**
  - `redirectUrl: ${origin}/login-callback`, `postLogoutRedirectUri: origin`
  - `useRefreshToken: true`, `silentRenew: true` (refresh-token based, **not** iframe based),
    `startCheckSession: false`, `renewTimeBeforeTokenExpiresInSeconds: 70`
  - IdP hint per user group (employees, partners, customers), `login_hint` from
    `localStorage`, overridable with a query param
  - Everything can be overridden through a custom config injection token (spread last)
- Storage: tokens **in memory**. Only transient protocol values
  (state, nonce, PKCE verifier, redirect) go to `sessionStorage`.
- `withAutoLogin()`: on `SilentRenewFailed` (the refresh token expires after about 30 min idle) it calls
  `authorize()`, which means a **full-page redirect** to the IdP.
- Access tokens are attached by a shared access token interceptor. No
  token exchange or audience handling happens on the client.
- **The web component workaround**: if the configured client id ends with
  `webcomp`, the web component **uses the host's client id** and **disables silent renew**
  (with a log message asking to migrate to a library). This is client-id borrowing, not token sharing. The web
  component runs a second OIDC client in the host document, so it needs a redirect URI that is
  registered for the host origin. Only the host client has one, hence the borrowing.
- The existing chat app is a standalone SPA (route `/chat`, SSE to its backend) and is not embedded anywhere,
  so there is no existing embedding precedent.

### IdP facts relevant to embedding (probed live, prod and preprod)

| Fact | Consequence |
| --- | --- |
| Login page sends `X-Frame-Options: SAMEORIGIN` and `Content-Security-Policy: frame-ancestors 'self'` | **Interactive login can never be rendered in an iframe** (neither in an assistant iframe nor in a hidden iframe) |
| `prompt_values_supported: ["none","login","consent"]` | Silent authorize (`prompt=none`) is possible: if an IdP session exists, the IdP redirects straight back with a code and renders no page, so the framing headers never matter |
| Keycloak cookies (observed: `AUTH_SESSION_ID`, `KC_AUTH_SESSION_HASH`) are `SameSite=None; Secure` | They are sent in embedded contexts unless the browser blocks third-party cookies |
| Apps live on `*.app.organization.com` / `*.app.preprod.organization.com`, IdP on `idp.organization.com` / `idp.preprod.organization.com` | **Same site** (same registrable domain). From the browser's point of view the IdP cookie is first party even inside the assistant iframe, so third-party-cookie blocking (Safari ITP, Firefox, Chrome settings) and storage partitioning do **not** apply. Local dev (`localhost`) is cross-site with the IdP, so silent SSO will fail there in Safari and Firefox. |
| `grant_types_supported` includes `urn:ietf:params:oauth:grant-type:token-exchange` | RFC 8693 token exchange is available on the realm (it must be enabled per client by the IdP team) |
| `check_session_iframe`, front-channel and back-channel logout supported | Session status and logout propagation options exist |

---

## 3. Auth options for an independent assistant

The core problem is that the standard SPA flow is a **full-page redirect to the IdP and back to
`${origin}/login-callback`**. Inside an embedded assistant you can neither navigate the host page away
nor render the IdP login page in a frame. The options below differ in where the assistant's tokens come
from.

### A. Iframe + own client + silent SSO (recommended)

```mermaid
sequenceDiagram
  participant U as User (host already logged in at the IdP)
  participant H as Host app (host.app.organization.com)
  participant A as Assistant iframe (assistant.app.organization.com)
  participant I as IdP / Keycloak (idp.organization.com)
  H->>A: <iframe src> on first open
  A->>H: ready
  H->>A: context (+ loginHint, idpHint, no tokens)
  A->>I: iframe navigates to /auth?client_id=assistant&prompt=none&login_hint=…&code_challenge=…
  I-->>A: 302 /login-callback?code=… (IdP session cookie is same site, no UI)
  A->>I: POST /token (code + PKCE verifier) via CORS (Web Origins)
  I-->>A: access + refresh token (aud = assistant), kept in memory
  A->>A: check id_token.sub == host user, then call assistant backend
  Note over A,I: login_required (no IdP session) → popup login fallback (window.open), never framed
```

- The assistant gets its **own client id** with redirect URI `https://assistant…/login-callback` and
  Web Origins set to the assistant origin. The host needs **no** auth changes and never shares tokens.
- Initial login uses `prompt=none` inside the iframe (top-level navigation of the iframe document, or a
  hidden nested iframe so the chat app does not reload). This works because the host user already has an
  IdP session and all parties are same site.
- Renewal uses refresh tokens over XHR (as the shared auth library already does). When the refresh token expires
  (about 30 min idle), do **another `prompt=none`** instead of the `withAutoLogin()` full redirect. If the
  IdP session itself is gone (`login_required`), use a **popup** (`authorizeWithPopUp` in
  `angular-auth-oidc-client`) or ask the host to re-login. Never render the framed login page, because it is
  blocked.
- Same user guarantee: the host passes non-secret hints in the context (`loginHint`, `idpHint`, maybe `sub`).
  The assistant sends `login_hint` / `kc_idp_hint` and verifies `id_token.sub` against the host hint. On a
  mismatch (shared machine, user switched) it refuses to answer.
- Logout: the host sends a `logout` protocol message, and the assistant drops its in-memory tokens. Optional
  IdP front-channel / back-channel logout for the assistant client.
- Shared auth library fit: `provideAppAuthentication()` with the custom config token can set the client and redirect,
  plus `customParamsAuthRequest: { prompt: 'none' }`. However, `withAutoLogin()` (full redirect on failure)
  must not be used as is: the assistant needs an "embedded" auth mode (silent first, popup fallback). This
  is the main library gap.
- Tradeoffs: an extra round trip (≈ 200–500 ms) on first open (hide it with `preload: 'intent'`), and an
  extra client registration per stage. Local dev needs a popup fallback or a same-site dev domain.

### B. Iframe + host token handoff via `postMessage`

- The host posts its access token (and refreshed tokens) to the assistant after the `ready` handshake (strict
  `targetOrigin` and origin checks).
- Pros: no second login, works on localhost, trivial to prototype.
- Cons: **couples the assistant to the host client**. The token audience and scopes are the host's, so the
  assistant backend must accept every host's tokens. The assistant cannot run standalone or refresh by
  itself, and every host must implement the handoff. A token crosses an origin boundary (low risk with strict
  origin checks, but it widens the blast radius). This is contrary to the "independent" goal.
- **B2: token exchange.** The host token is handed to the **assistant backend**, which exchanges it at the IdP
  (RFC 8693, advertised by the realm) for an assistant-audience token. This fixes the audience problem,
  but the backend still depends on the host-issued token and the IdP team must allow exchange per client.

### C. Web component + own client

- The web component runs on the host origin. A redirect URI on the host origin would require registering
  **every host origin** on the assistant client, and a full-page redirect would navigate the host away. The
  only workable flows are popup or hidden-iframe `prompt=none` with a callback page served from the
  assistant origin that `postMessage`s the code back to the host document (custom glue).
- Two `angular-auth-oidc-client` instances in one document share `sessionStorage` keys
  (same `configId`) and the host's global interceptors may attach the **host** token to assistant
  calls. This is exactly the collision class the `*webcomp` workaround papers over.
- Tokens live in the host JS realm, so there is no isolation from host code (and vice versa).

### D. Web component / JSLib using the host token (status quo for in-process extensions)

- The host's interceptor attaches the host token, and the assistant backend accepts the host audience. This
  is the officially recommended path in the shared auth library ("migrate the webcomponent to a jslib").
- Maximum coupling: same Angular version, released with the host. It is a good fit for a library and
  the opposite of an independent assistant.

### E. Assistant BFF with cookie session (complements A)

- The assistant backend runs the code flow as a **confidential client** and keeps tokens server side. The
  iframe gets an `HttpOnly; Secure; SameSite=Lax` session cookie on the assistant origin (same site inside the
  host, so it is sent). Silent login is again `prompt=none` in the iframe, through the backend.
- Pros: no tokens in the browser at all, and the LLM backend needs a server anyway (streaming, keys, tool
  calls, audit). It also allows server-side token exchange towards downstream APIs.
- Cons: more infrastructure, plus session and CSRF handling.

### Summary

| Option | Independence | Security | Complexity | UX |
| --- | --- | --- | --- | --- |
| **A. Iframe + own client + `prompt=none`** | High | High | Medium (embedded-mode auth needed in the shared auth library) | Silent in practice, popup only if the IdP session is gone |
| B. Iframe + token handoff | Low (bound to host client / audience) | Medium | Low | Silent |
| B2. Handoff + token exchange | Medium | Medium–high | Medium (IdP config, backend) | Silent |
| C. Web component + own client | Medium | Low (shared realm) | High (custom glue, storage collisions) | Popup / silent |
| D. JSLib / host token | None | Medium | Low | Silent |
| E. A + BFF | High | Highest | High | Silent |

**Recommendation:** start with **A** (iframe, own client, silent `prompt=none` with a popup fallback,
`login_hint` / `sub` alignment through the context protocol). Move to **E** once the assistant backend
exists. Use **B** only as a short-lived prototype shortcut.

### Open questions for the IdP / platform team

1. Can we get a dedicated assistant client per stage with redirect URI and Web Origins on the assistant domain?
2. Do the refresh-token and SSO session idle / max lifetimes (≈ 30 min refresh per the shared auth library) stay as they are?
3. Is token exchange enabled or permitted for app clients (needed for B2 / E downstream calls)?
4. Will every host that embeds the assistant run on an `organization.com` subdomain? A
   host on another registrable domain turns the IdP cookie into a **third-party** cookie, and silent SSO
   then breaks in Safari and Firefox.
5. Would the shared auth library accept an "embedded" auth feature (silent `prompt=none` first, popup fallback, no full redirect)?

---

## 4. Next steps in this demo

- Add a mock OIDC provider (for example a local Keycloak in a container with a `prompt=none` capable client) to
  prototype option A end to end, including the popup fallback and `sub` alignment.
- Extend the protocol with `auth-hint` (host → assistant) and `logout` messages.
