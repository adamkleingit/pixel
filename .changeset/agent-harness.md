---
'@getpixel/ui': minor
'@getpixel/server': minor
'@getpixel/agent': minor
---

Add `@getpixel/agent` (AI SDK HarnessAgent for Claude Code / Cursor) with an in-app AI pane, export `@getpixel/server/dropbox`, and remove the pixel/stop-pixel skills in favor of an npm script that launches server + agent.

**BREAKING:** `install-skill` and bundled skill files are removed. Add a `pixel` npm script that runs `@getpixel/server` and `@getpixel/agent` instead.
