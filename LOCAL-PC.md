# AIAnalyze on your Windows PC

The Lovable preview uses the same dashboard as the local app, with fixture fallback. It is not a connection to your PC.

## Static Windows-service delivery

Run `bun run build:local` to produce `dist-local/index.html` and bundled assets. Copy the **contents** of `dist-local` to the service's `wwwroot`. Open `http://127.0.0.1:5280/`. This entry is plain React and static assets, with no Node server, remote fonts, analytics or external image requests.

All app navigation uses hash URLs, and all service requests use relative `/api/...` paths. The static build uses `base: '/'`, as required by the Windows service (not Electron). `?mock=1` explicitly uses the bundled `src/features/aianalyze/ui-fixtures.json`; the first failed status request also switches to fixtures. Sample mode is visibly labeled. Later service failures show a service-unavailable state.

## Existing local endpoints

No service or Anthropic credentials are created here. The existing Windows service supplies health runs, measurements, alerts and chat. API payloads follow the uploaded fixtures. Session detail fixtures are provided only for session 14; other sample detail links honestly report missing data. Chat sends JSON to `/api/chat` and reads server-sent events. API keys are never handled by the UI.

The local build is configured but the production artifact size and behavior with a real Windows service must be checked during packaging. Offline assets are bundled directly; a service worker or PWA is unnecessary for a locally served PC app.

## Cooling service

`GET /api/cooling` is polled every 5 seconds while Health, Live or System is visible. HTTP 503 means waiting for the first reading, not a failed PC service. The exact desktop and laptop examples are bundled in `cooling-fixtures.json`.

GPU fans are matched by adapter name; each rotates only when its own RPM is positive and zero-RPM mode is off. Percent controls illustrative animation speed, not a physical rotation simulation. Null readings remain unknown. PC-wide `coolingType` is labelled as detected with `coolingTypeReason`; Liquid does not prove the GPU itself has a liquid block. Pumps and CPU/case fans are shown separately. Cooling errors clear animated readings until a successful response. The motherboard remains schematic.

## Memory service

`GET /api/memory` is read on Health/System entry, every 30 seconds while visible, and when the health report timestamp changes. HTTP 503 means waiting for the first health check. The exact supplied desktop sample is bundled in `memory-fixtures.json`. Installed sticks retain service slot, bank and channel labels; remaining slots are unnamed and empty. The schematic groups installed sticks in reported order, not an inferred motherboard layout. Configured MT/s is the main speed; a higher reported speed is secondary. Null values stay unknown, with no inferred XMP speed or RAM activity. The service's check is shown under the slot map; Health uses its existing check if supplied, otherwise includes the memory endpoint's check once. Ask about this uses the existing local assistant.

## Accounts, privacy and feedback

All account state comes from `GET /api/account`; no additional profiles, identity provider or hosted backend is created. Sign-in navigates the entire browser to the service's `/auth/sign-in`; `#signed-in` reads the account, shows confirmation and removes the callback hash. Mock sign-in is disabled rather than inventing an authentication flow. Sign-out posts JSON to `/api/account/sign-out` and reads the account again.

Privacy Settings reads `GET /api/privacy`, shows the service's exact preview JSON, and saves only `{ "share": true|false }`. A null consent value shows the Health banner until a choice successfully saves. Feedback posts only `{ target, kind, helpful }` to `/api/feedback`; the service owns storage and uploads. Answer votes appear only on completed streams, not interrupted answers. Sample preference changes stay within the mock LocalApi instance. `account-fixtures.json` preserves the supplied account example; its privacy preview is an empty, explicitly sample preview, not a fabricated hardware snapshot.

## Assistant home, tool steps and email alerts

The Assistant tab (`#/`) is the home screen; Health moved to `#/health`. It reads `GET /api/assistant/overview` every 5 seconds and `GET /api/trends` every 5 minutes while visible, and shows the status card, "What I'm watching" (live issues, failing checks and potential problems, each with an Ask button that sends its `question`) and a Trends card with sparklines. The chat is docked in the page there and is the slide-in drawer on other tabs; both show the same conversation (`useChat` in `chat.tsx`). The empty conversation shows a local greeting with the overview's headline and `suggestedQuestions`; it is never sent to the model.

The chat stream may contain `{ "tool": { "name", "label" } }` events: each label is shown as a step above the answer, with a spinner until the next event and then a check mark.

Settings has an Assistant line (from `GET /api/account`), a Notifications section (`GET`/`POST /api/notifications`, `POST /api/notifications/test`; the toggle is disabled with the service's `reason` when unavailable, and sign-in is the `/auth/sign-in` link) and the Privacy section.

Since December 2026 the GitHub repository is the source of truth for this UI; Lovable is used to design new screens, which are then ported here.
