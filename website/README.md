# GR Catgirl Code website

This is the native HTML, CSS, and JavaScript GitHub Pages site. It has no build step or production server. The site connects to the Rust engine configured in `engine-config.js`; it does not simulate model responses.

## Engine API contract

- `GET /api/health` is the unauthenticated liveness check.
- `GET /api/status`, `/api/models`, `/api/workspaces`, and `/api/tasks` require a bearer token.
- `POST /api/tasks` accepts `instruction`, optional `workspace_id`, `model`, and `attachments`. It returns `{ "id": "...", "status": "queued" }`.
- `GET /api/tasks/{id}` returns the saved task record.
- `GET /api/tasks/{id}/events` streams actual engine events using Server-Sent Events. `/events/history` returns saved events for recovery.
- `POST /api/tasks/{id}/cancel`, `/resume`, `/approve`, and `/reject` control an existing task. Approval and rejection send the `approval_id` received in an `approval_required` event.

The site displays engine task states (`queued`, `running`, `awaiting_approval`, `complete`, `incomplete`, `failed`, and `cancelled`) and event data returned by the API. Models load automatically into the model selector. Tasks use the engine's first configured approved workspace; the interface has no project or branch selector. Task cancel, resume, and approval endpoints remain available to API clients but are not exposed as website controls.

The attachment picker submits UTF-8 text files (up to 48 KiB total) as task context. Images and binary files are rejected because the current inference pipeline is text-only; selecting an image does not send it to the model.

## Connection and security

Set `GR_API_TOKEN`, `GR_WORKSPACE_ROOTS` (semicolon-separated approved paths), and `GR_CORS_ORIGINS` when starting the engine. The API binds to `127.0.0.1:8787` by default. The public engine endpoint is configured in `engine-config.js`. The interface has no engine-connection or token-entry controls. Authenticated requests can use `window.GR_ENGINE_TOKEN` only when a trusted runtime injects it; never put the bearer token in `engine-config.js`, other committed website files, or a URL. GitHub Pages does not provide a secure way to inject this secret, so a secure authenticated website-to-engine mechanism is still required for public Pages use. Codespaces port sign-in cookies do not replace the engine's bearer-token requirement.

Generated content is rendered as text, not HTML. The website deployment branch remains separate from the engine source branch; the UI has no Git branch selection or switching.

No live model inference or remote Codespaces connection is claimed by this documentation.
