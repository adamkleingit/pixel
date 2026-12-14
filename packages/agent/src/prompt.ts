import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export type TaskKind = 'edit' | 'comment' | 'recording'

const STANDING = `You are Pixel's coding agent. Apply the user's visual edits, comments, or spoken brief to this repository's source.

Rules:
- Prefer design-token symbolic forms when a change carries a \`source\` binding (utility class, css-var, or theme-path) — do not hardcode the resolved value unless the symbolic form cannot be applied.
- Match existing code style; keep diffs small and focused.
- Locate elements via the DOM \`target\` chain (tag · id · classes · text); the last entry is the edited/pinned element.
- When done, briefly summarize what you changed and which files you touched.`

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return null
  }
}

/** Detect task kind from files present in the claimed working directory. */
export function detectTaskKind(dir: string): TaskKind {
  if (existsSync(join(dir, 'comments.json'))) return 'comment'
  if (existsSync(join(dir, 'edits.json'))) return 'edit'
  return 'recording'
}

/**
 * Build a harness prompt from a claimed Pixel task directory.
 * Covers saved edits, comments, and recordings (timeline brief).
 */
export function buildTaskPrompt(dir: string): { kind: TaskKind; prompt: string } {
  const kind = detectTaskKind(dir)

  if (kind === 'comment') {
    const data = readJson<{ url?: string; comments?: unknown[] }>(join(dir, 'comments.json'))
    const comments = data?.comments ?? []
    return {
      kind,
      prompt: `${STANDING}

A **comment** batch landed (${comments.length} pin${comments.length === 1 ? '' : 's'}) from ${data?.url ?? 'the app'}.
Each pin has a DOM \`target\` chain and a \`body\` note — treat the body as the brief for that element.

\`comments.json\`:
\`\`\`json
${JSON.stringify(data, null, 2)}
\`\`\`

Carry out what the notes ask for in the codebase.`,
    }
  }

  if (kind === 'edit') {
    const data = readJson<{ url?: string; changes?: unknown[] }>(join(dir, 'edits.json'))
    const changes = data?.changes ?? []
    return {
      kind,
      prompt: `${STANDING}

A **saved edit** batch landed (${changes.length} change${changes.length === 1 ? '' : 's'}) from ${data?.url ?? 'the app'}.
The user already sees these live in the running app — write them into source so they persist.
Apply each change's \`after\` value (or its \`source\` token form when present). Group by element; later changes to the same (element, property) win.

\`edits.json\`:
\`\`\`json
${JSON.stringify(data, null, 2)}
\`\`\``,
    }
  }

  const timeline = readJson<unknown>(join(dir, 'timeline.json'))
  const transcript = readJson<unknown>(join(dir, 'transcript.json'))
  const hasSnaps = existsSync(join(dir, 'snaps'))

  return {
    kind,
    prompt: `${STANDING}

A **recording** landed. Read the brief below and implement what the user asked for while pointing at the UI.

Task directory: \`${dir}\`
${hasSnaps ? `Screenshots are under \`${join(dir, 'snaps')}\` (frame-* full-page grids; snap-* region shots).` : 'No snapshot folder.'}

\`timeline.json\` (primary brief — speech beats paired with clicks/rects):
\`\`\`json
${JSON.stringify(timeline, null, 2)}
\`\`\`
${
  transcript
    ? `
\`transcript.json\`:
\`\`\`json
${JSON.stringify(transcript, null, 2)}
\`\`\`
`
    : ''
}`,
  }
}
