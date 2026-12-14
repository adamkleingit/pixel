# Agent harness

## Problem

Pixel previously relied on a Claude Code / Cursor **skill** that polled
`.pixel/inbox` via `npx @getpixel/server watch`. That put the coding agent in
the loop manually and offered no in-app view of what the agent was doing.

## Design

A long-lived **`@getpixel/agent`** process:

1. Claims dropbox tasks with `watchAndClaim` / finishes with `finish` imported
   from `@getpixel/server/dropbox` (same filesystem contract as before).
2. Runs each task (and optional user chat) through Vercel AI SDK
   `HarnessAgent` with a selectable harness (`claude-code` | `cursor`) on
   `ai-sandbox-local` pointed at the project directory.
3. Keeps **one** harness session for the process lifetime.
4. Exposes AI SDK UI chat (`POST /api/chat`) for the in-app panel and a
   WebSocket for idle/busy status + task-pushed UI messages.

The ingest **server** and **UI** save path are unchanged (HTTP → `.pixel/`).

```
UI ──HTTP──► server ──write──► .pixel/
UI ◄─useChat+WS── agent ──dropbox APIs──► .pixel/
                      └── HarnessAgent ──► local repo
```

### Auth

`auth: 'auto'` + `homeDirectory: homedir()` so Claude Code / Cursor can use
native CLI subscription login. Claude Code works without `ANTHROPIC_API_KEY`.
Cursor may still need `CURSOR_API_KEY` if native resolution fails.

### Client

- `PixelConfig.agent?: { url }` enables the AI bar icon and bottom `AgentPane`
  (`@ai-sdk/react` `useChat`).
- Composer sends only when the agent is idle.
- If the server and/or agent are unreachable, show a copy-to-clipboard prompt
  asking the coding agent to start Pixel (`npm run pixel`).

### Skill removal

`pixel` / `stop-pixel` skills and `install-skill` are removed. README instructs
installing agents to add an npm script that launches server + agent. Time-travel
`<PixelStateRoot>` remount boundary remains required in the README.

## Files

| Area | Path |
|------|------|
| Tech spec | `tech-specs/agent-harness.md` |
| Dropbox export | `packages/server` → `@getpixel/server/dropbox` |
| Agent package | `packages/agent` |
| UI panel | `packages/ui` (`AgentPane`, config, disconnect UX) |
| Docs | `README.md`, `AGENTS.md` |

## Test plan

- Unit: prompt builder (edit/comment/recording); idle-gate; disconnect copy text.
- E2e: mock agent HTTP/WS — open panel, busy disables send, disconnect banner.
  No real harness credentials in CI.

## Risks

- Harness packages are experimental (breaking API risk).
- `ai-sandbox-local` is third-party; no isolation (intentional for local edits).
- Cursor native auth may still require `CURSOR_API_KEY` in practice.
