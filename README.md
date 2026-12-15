# Assistant integration demo

Angular CLI workspace (Angular 22, zoneless, Angular Material) that shows how to embed an
independently built and deployed **assistant** app into a **host** SPA, comparing two integration modes:
**iframe** and **web component**.

| Project              | Type         | URL                     | Purpose                                                                     |
| -------------------- | ------------ | ----------------------- | --------------------------------------------------------------------------- |
| `host`               | app          | http://localhost:4444   | Example SPA: dashboard, customers, claims, context sharing and auth explainers |
| `assistant`          | app          | http://localhost:4445   | Independent assistant (chat) app, used in **iframe** mode (or standalone)   |
| `assistant-element`  | app (build)  | http://localhost:4446   | Same assistant sources, built as `<demo-assistant>` custom element (`main.js`) |
| `assistant-launcher` | lib          | –                       | Bubble + overlay + chat host, collects + pushes context, lazy loads assistant |
| `assistant-contract` | lib          | –                       | Shared types + message protocol (the only coupling between host and assistant) |
| `brand`              | scss + fonts | –                       | Angular Experts brand theme (colors, Sora / Gabarito / JetBrains Mono)       |
| Keycloak (`keycloak/`) | container  | http://localhost:4447   | Real OIDC identity provider, realm `demo` imported on start                  |
| `backend/`           | node         | http://localhost:4448   | Fake resource server, verifies access tokens and explains each decision      |

## Run

Prerequisites:

- Node 24.15+ (see `.nvmrc`) or 22.22+
- [podman](https://podman.io) (preferred, rootless) or docker, used only to run Keycloak.
  On macOS / Windows start the VM first: `podman machine init` (once), then `podman machine start`.
  To force an engine use `CONTAINER_ENGINE=docker npm start`.
- free ports 4444-4448

```fish
npm install
npm start   # Keycloak + backend + host + assistant + assistant-element, Ctrl+C stops everything
```

`npm start` first runs a preflight check (Node version, dependencies, container engine, free ports)
and explains what to fix. The first run pulls the Keycloak image (~450 MB), after that Keycloak needs
~25 s. Wait for the `✔ Everything is up` banner in the `ready` output, then open
http://localhost:4444 and sign in as `anna / demo` (or `ben / demo`). The **Context sharing** page
(`/context`) explains what the host shares with the assistant and lets you change it live. Click the bubble in the bottom right corner. Switch between
`iframe` and `web component` in the toolbar (or use `?assistant=iframe|web-component`), toggle
**Context** to see exactly what is sent to the assistant.

Try: "Where am I?", "Summarize this customer", type into the customer search and ask
"How many customers do I see?", or "Go to claims" (assistant → host navigation).

### Embedded vs standalone harness

It is the same assistant app in every case: the same sources and, for the iframe, the same build on
http://localhost:4445. The toolbar's **open harness ↗** link opens it in a new tab. The host passes the
mode like the context, as `AssistantMode` from `assistant-contract`: the launcher embeds with
`?mode=assistant` (iframe URL) or `element.mode = 'assistant'` (web component), and the standalone link
opens `?mode=harness`. Without a param the assistant falls back to `assistant` inside a frame and
`harness` on its own.

| Mode                          | Threads           | Context                          | Storage          | Auth                                       |
| ----------------------------- | ----------------- | -------------------------------- | ---------------- | ------------------------------------------ |
| Embedded (iframe / web comp.) | **single thread** | follows the host page, pushed    | `sessionStorage` | silent SSO in the iframe / host token (WC) |
| Standalone harness (own tab)  | **multiple threads** (new, switch, delete) | none, no host       | `localStorage`   | own full page redirect, instant with SSO  |

Embedded, the chat belongs to the host page the user is working on, so one thread that records each
navigation as context is the natural model. Standalone there is no host, so the app acts as a harness
for general conversations, useful to develop and test the assistant without any host.

## Auth flows

The host page **Auth flows** (`/auth`) shows the live host session, the IdP and client library
configuration with the reasoning behind each setting, the constraints and the tradeoffs. The
assistant has an **Auth** tab with its own side: flow, token claims, what it received from the host,
the backend verification of the last message, event log and buttons to trigger edge cases.

| Mode          | How the assistant gets a token                                                                                       | Backend accepts it because        |
| ------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| iframe        | own public client `demo-assistant`, silent `prompt=none` code flow inside the iframe, popup fallback on `login_required` | `aud` contains `assistant-api`    |
| web component | host pushes its own access token as element property after every renewal                                              | `host-api` is explicitly trusted  |

Access tokens live 120 s on purpose so renewals are visible. To see the coupling of the web
component flow, restart the backend with `ASSISTANT_TRUSTS_HOST_TOKENS=false npm run backend`.

Identity provider:

- admin console http://localhost:4447/admin (`admin / admin`), realm definition in `keycloak/import/demo-realm.json`
- runs as `podman run --rm` (`scripts/idp.mjs`), so the container and all its state are deleted when it stops; leftovers from a crashed run are removed on the next start
- on SELinux systems (Fedora, RHEL) the realm and theme mounts are relabeled automatically
- `npm run idp:stop` removes a stray container, `npm run idp:clean` also deletes the cached image (~450 MB)

## How it works

```mermaid
flowchart LR
  subgraph Host app :4444
    R[Router + routes data.assistant] --> CS[AssistantContextService]
    F[Feature components<br/>assistantFeatureContext] --> CS
    CS --> L[AssistantLauncher<br/>bubble + overlay + chat host]
  end
  L -- "iframe: postMessage (origin checked)" --> A1[assistant :4445]
  L -- "web component: element properties / DOM events" --> A2["&lt;demo-assistant&gt; from :4446/main.js"]
  A1 -- "ready / close / navigate" --> L
  A2 -- "ready / close / navigate" --> L
```

- **Host context** (`provideAssistant({ host: { name, version, environment }, ... })`): app name,
  version, environment, origin and locale.
- **Route context**: on every `NavigationEnd` the URL, route pattern (`customers/:id`), title,
  params, query params and `data.assistant.feature` are read from the router state.
- **Feature context**: `assistantFeatureContext(() => ({ customer: this.customer() }))` in any
  component registers a reactive contribution, which is removed when that component is destroyed.
  Static values can also be declared in `data.assistant.context` on the route.
- The context is a `computed` signal with a `revision` counter. The launcher pushes it on every change,
  and the assistant ignores stale revisions.
- **Lazy loading**: nothing is loaded until the bubble is opened (`preload: 'open'`, the demo default), hovered or
  focused (`'intent'`), or the browser becomes idle (`'idle'`). After loading, the assistant stays
  mounted inside the hidden overlay so its state survives close/open.
- **Handshake**: the assistant sends `ready`, and the launcher then sends the latest context and visibility.
  Messages sent before `ready` are coalesced (latest per type).

See [docs/assistant-integration-research.md](docs/assistant-integration-research.md) for the
iframe vs web component analysis and the authentication research.
