#!/usr/bin/env node
/**
 * Lightweight stand-in for `@getpixel/agent` used by Playwright e2e.
 * Speaks the same HTTP + WS surface without a real HarnessAgent.
 */
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

const port = Number(process.env.PIXEL_AGENT_PORT ?? 41901)
let status = 'idle'
const clients = new Set()

function broadcast(msg) {
  const raw = JSON.stringify(msg)
  for (const ws of clients) {
    if (ws.readyState === 1) ws.send(raw)
  }
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'content-type')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
}

const server = createServer(async (req, res) => {
  setCors(res)
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url || '/', `http://localhost:${port}`)

  if (url.pathname === '/__set-status') {
    status = url.searchParams.get('status') === 'busy' ? 'busy' : 'idle'
    broadcast({ type: 'status', status })
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status }))
    return
  }

  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, status }))
    return
  }

  if (url.pathname === '/api/status') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status, messages: [] }))
    return
  }

  if (url.pathname === '/api/chat' && req.method === 'POST') {
    if (status === 'busy') {
      res.writeHead(409, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: 'Agent is busy' }))
      return
    }
    status = 'busy'
    broadcast({ type: 'status', status })

    let body = ''
    for await (const chunk of req) body += chunk
    const parsed = JSON.parse(body || '{}')
    const lastUser = [...(parsed.messages || [])].reverse().find((m) => m.role === 'user')
    const userText =
      lastUser?.parts?.find((p) => p.type === 'text')?.text ??
      lastUser?.content ??
      'hello'

    res.writeHead(200, {
      'content-type': 'text/plain; charset=utf-8',
      'x-vercel-ai-ui-message-stream': 'v1',
    })
    const id = `msg-${Date.now()}`
    res.write(`data: ${JSON.stringify({ type: 'start', messageId: id })}\n\n`)
    res.write(`data: ${JSON.stringify({ type: 'text-start', id: 't1' })}\n\n`)
    res.write(
      `data: ${JSON.stringify({ type: 'text-delta', id: 't1', delta: `Echo: ${userText}` })}\n\n`,
    )
    res.write(`data: ${JSON.stringify({ type: 'text-end', id: 't1' })}\n\n`)
    res.write(`data: ${JSON.stringify({ type: 'finish' })}\n\n`)
    res.write('data: [DONE]\n\n')
    res.end()

    status = 'idle'
    broadcast({ type: 'status', status })
    return
  }

  res.writeHead(404)
  res.end('not found')
})

const wss = new WebSocketServer({ server, path: '/ws' })
wss.on('connection', (ws) => {
  clients.add(ws)
  ws.send(JSON.stringify({ type: 'status', status }))
  ws.on('close', () => clients.delete(ws))
})

server.listen(port, () => {
  console.log(`[mock-agent] http://localhost:${port}`)
})
