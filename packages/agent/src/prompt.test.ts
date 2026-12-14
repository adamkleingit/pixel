import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildTaskPrompt, detectTaskKind } from './prompt.js'

function tmpTask(): string {
  return mkdtempSync(join(tmpdir(), 'pixel-agent-prompt-'))
}

describe('buildTaskPrompt', () => {
  it('detects and prompts for edits', () => {
    const dir = tmpTask()
    writeFileSync(
      join(dir, 'edits.json'),
      JSON.stringify({
        url: 'http://localhost/',
        changes: [{ kind: 'text', name: '', before: 'A', after: 'B', target: [] }],
      }),
    )
    expect(detectTaskKind(dir)).toBe('edit')
    const { kind, prompt } = buildTaskPrompt(dir)
    expect(kind).toBe('edit')
    expect(prompt).toContain('saved edit')
    expect(prompt).toContain('"after": "B"')
  })

  it('detects and prompts for comments', () => {
    const dir = tmpTask()
    writeFileSync(
      join(dir, 'comments.json'),
      JSON.stringify({
        url: 'http://localhost/',
        comments: [{ body: 'Make this bigger', target: [], x: 1, y: 2 }],
      }),
    )
    expect(detectTaskKind(dir)).toBe('comment')
    const { kind, prompt } = buildTaskPrompt(dir)
    expect(kind).toBe('comment')
    expect(prompt).toContain('comment')
    expect(prompt).toContain('Make this bigger')
  })

  it('prompts for recordings from timeline', () => {
    const dir = tmpTask()
    mkdirSync(join(dir, 'snaps'))
    writeFileSync(
      join(dir, 'timeline.json'),
      JSON.stringify({ beats: [{ kind: 'speech', text: 'Move the button' }] }),
    )
    expect(detectTaskKind(dir)).toBe('recording')
    const { kind, prompt } = buildTaskPrompt(dir)
    expect(kind).toBe('recording')
    expect(prompt).toContain('recording')
    expect(prompt).toContain('Move the button')
    expect(prompt).toContain('snaps')
  })
})
