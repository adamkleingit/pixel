import { createServer } from 'node:http'
import cors from 'cors'
import express from 'express'
import { WebSocketServer } from 'ws'
import type { UIMessage } from 'ai'
import type { AgentRuntime } from './runtime.js'
import { parseClientMessage, type WsServerMessage } from './protocol.js'

export function startAgentServer(runtime: AgentRuntime, port: number): Promise<void> {
  const app = express()
  app.use(cors())
  app.use(express.json({ limit: '4mb' }))

  app.get('/health', (_req, res) => {
    res.json({ ok: true, status: runtime.getStatus() })
  })

  app.get('/api/status', (_req, res) => {
    res.json({ status: runtime.getStatus(), messages: runtime.getMessages() })
  })

  app.post('/api/chat', async (req, res) => {
    const body = req.body as { id?: string; messages?: UIMessage[] }
    if (!body?.messages || !Array.isArray(body.messages)) {
      res.status(400).json({ error: 'Missing messages' })
      return
    }
    try {
      const response = await runtime.handleChat({ id: body.id, messages: body.messages })
      if (!response) {
        res.status(409).json({ error: 'Agent is busy' })
        return
      }
      // Pipe Web Response into Express.
      res.status(response.status)
      response.headers.forEach((value, key) => {
        res.setHeader(key, value)
      })
      if (response.body) {
        const reader = response.body.getReader()
        try {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            res.write(value)
          }
        } finally {
          res.end()
        }
      } else {
        res.end()
      }
    } catch (err) {
      console.error('[pixel-agent] chat error:', err)
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
      } else {
        res.end()
      }
    }
  })

  const server = createServer(app)
  const wss = new WebSocketServer({ server, path: '/ws' })

  wss.on('connection', (ws) => {
    const send = (msg: WsServerMessage) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
    }
    const unsubscribe = runtime.subscribe(send)

    ws.on('message', (data) => {
      const raw = typeof data === 'string' ? data : data.toString()
      const msg = parseClientMessage(raw)
      if (!msg) return
      // Chat over WS is not used when useChat talks HTTP; reject politely.
      send({
        type: 'error',
        message: 'Send chat via POST /api/chat (useChat). WebSocket is for status and task push.',
      })
    })

    ws.on('close', () => unsubscribe())
  })

  return new Promise((resolve, reject) => {
    server.listen(port, () => {
      console.log(`[pixel-agent] listening on http://localhost:${port} (ws /ws)`)
      resolve()
    })
    server.on('error', reject)
  })
}
