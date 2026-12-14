import { describe, expect, it } from 'vitest'
import { buildDisconnectCopy, disconnectLabel } from './disconnect-copy'

describe('buildDisconnectCopy', () => {
  it('mentions server-only launch when only the server is down', () => {
    const text = buildDisconnectCopy('server')
    expect(disconnectLabel('server')).toMatch(/server/i)
    expect(text).toContain('@getpixel/server')
    expect(text).toContain('npm run pixel')
  })

  it('mentions agent-only launch when only the agent is down', () => {
    const text = buildDisconnectCopy('agent')
    expect(disconnectLabel('agent')).toMatch(/agent/i)
    expect(text).toContain('@getpixel/agent')
    expect(text).toContain('npm run pixel')
  })

  it('asks for both processes and PixelStateRoot when both are down', () => {
    const text = buildDisconnectCopy('both')
    expect(text).toContain('@getpixel/server')
    expect(text).toContain('@getpixel/agent')
    expect(text).toContain('PixelStateRoot')
    expect(text).toContain('npm run pixel')
  })
})
