import type { UIMessage } from 'ai'

/** Agent busy/idle status pushed over the WebSocket. */
export type AgentStatus = 'idle' | 'busy'

export type WsServerMessage =
  | { type: 'status'; status: AgentStatus }
  | { type: 'task'; id: string; kind: string }
  | { type: 'messages'; messages: UIMessage[] }
  | { type: 'error'; message: string }

export type WsClientMessage = { type: 'chat'; text: string }

export function parseClientMessage(raw: string): WsClientMessage | null {
  try {
    const data = JSON.parse(raw) as { type?: string; text?: string }
    if (data.type === 'chat' && typeof data.text === 'string') {
      return { type: 'chat', text: data.text }
    }
  } catch {
    /* ignore */
  }
  return null
}
