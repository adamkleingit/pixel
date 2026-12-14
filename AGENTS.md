# AGENTS.md

## Cursor Cloud specific instructions

Pixel is an npm-workspaces monorepo (Node 22+). The Cloud environment's `install`
script (`.cursor/scripts/bootstrap.sh`) runs `npm ci`, installs Playwright
Chromium, and builds `@getpixel/ui`. A **`dev`** terminal starts automatically with
`npm run dev` (UI watch + ingest server + agent + example app).

### Dev processes

Confirm the processes are up:

- Example app: http://localhost:5280/
- Ingest server: http://localhost:41889
- Coding agent: http://localhost:41900 (`/health`, `/ws`, `/api/chat`)

`npm run pixel` runs server + agent only; `npm run dev` runs everything.

Do **not** use the old `pixel` / `stop-pixel` skills — they were removed. Tasks are
claimed and applied by `@getpixel/agent` automatically.

### Workspaces / services

- `@getpixel/ui` (`packages/ui`) — in-page React SDK, built with `tsup`. The example
  app consumes its **built `dist/`**, not its source, so the SDK must be built before
  the example (or the app) can run. `npm run dev` handles this: it builds the UI once,
  then runs the UI in `--watch` alongside the server, agent, and example.
- `@getpixel/server` (`packages/server`) — Express ingest server. In dev it listens on
  port **41889** and writes recordings/edits to a dropbox at `./.pixel/inbox` (its
  `dev` script points `PIXEL_PROJECT_DIR` at `examples/basic`). Whisper transcription
  runs in-process. Dropbox helpers are also exported as `@getpixel/server/dropbox`.
- `@getpixel/agent` (`packages/agent`) — claims dropbox tasks and runs them through
  AI SDK `HarnessAgent` (Claude Code or Cursor) on `ai-sandbox-local`. Streams to the
  UI via AI SDK UI (`useChat`) + WebSocket status.
- `@getpixel/example` (`examples/basic`) — Vite demo app on port **5280**.

### Run everything (dev)

- `npm run dev` — builds `@getpixel/ui`, then runs UI watch + server (41889) + agent
  (41900) + example (5280). Open http://localhost:5280/ .
- Pieces: `npm run ui`, `npm run server`, `npm run agent`, `npm run example`,
  `npm run pixel` (server + agent).

### Lint / test / build

- Typecheck: `npm run typecheck -w @getpixel/ui`, `-w @getpixel/server`, `-w @getpixel/agent`.
- Unit tests: `npm test` (Vitest, jsdom).
- E2E: `npm run test:e2e` (Playwright).
- A PR that changes anything under `packages/*` must include a Changeset
  (`npx changeset`) or the `changeset` CI job fails.

### Gotchas

- CI runs on Node 24; local dev works on Node 22. Both are fine.
- Time travel requires `<PixelStateRoot>` around app content (Overlay outside).
- Core flow: open the example, edit/record/comment, Save — task lands under
  `.pixel/inbox/<id>/`; `@getpixel/agent` claims it and applies changes. Open the
  AI icon in the bar to watch / chat with the agent.
