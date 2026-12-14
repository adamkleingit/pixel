import { useCallback, useEffect, useRef, useState } from 'react'
import type { UIMessage } from 'ai'

export type AgentBusyStatus = 'idle' | 'busy' | 'unknown'

export interface AgentConnection {
  /** True when the WebSocket (or last health check) failed. */
  agentDown: boolean
  status: AgentBusyStatus
  /** Task-pushed / replayed messages from the agent WS. */
  pushedMessages: UIMessage[]
  connected: boolean
}

function toWsUrl(httpBase: string): string {
  const u = new URL(httpBase)
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
  u.pathname = '/ws'
  u.search = ''
  u.hash = ''
  return u.toString()
}

/**
 * Maintain a WebSocket to the Pixel agent for status + task-pushed messages.
 * Reconnects with simple backoff while `url` is set.
 */
export function useAgentConnection(url: string | undefined): AgentConnection {
  // Assume unreachable until the first successful open — so the disconnect
  // banner can appear while connecting / when the socket never opens.
  const [agentDown, setAgentDown] = useState(() => Boolean(url))
  const [status, setStatus] = useState<AgentBusyStatus>('unknown')
  const [pushedMessages, setPushedMessages] = useState<UIMessage[]>([])
  const [connected, setConnected] = useState(false)
  const backoffRef = useRef(500)

  useEffect(() => {
    if (!url) {
      setAgentDown(false)
      setStatus('unknown')
      setPushedMessages([])
      setConnected(false)
      return
    }

    setAgentDown(true)
    setConnected(false)

    let cancelled = false
    let ws: WebSocket | null = null
    let timer: ReturnType<typeof setTimeout> | null = null

    const connect = () => {
      if (cancelled) return
      try {
        ws = new WebSocket(toWsUrl(url))
      } catch {
        setAgentDown(true)
        setConnected(false)
        schedule()
        return
      }

      ws.onopen = () => {
        if (cancelled) return
        backoffRef.current = 500
        setConnected(true)
        setAgentDown(false)
      }

      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(String(ev.data)) as {
            type?: string
            status?: string
            messages?: UIMessage[]
          }
          if (data.type === 'status' && (data.status === 'idle' || data.status === 'busy')) {
            setStatus(data.status)
          } else if (data.type === 'messages' && Array.isArray(data.messages)) {
            setPushedMessages(data.messages)
          }
        } catch {
          /* ignore malformed */
        }
      }

      ws.onclose = () => {
        if (cancelled) return
        setConnected(false)
        setAgentDown(true)
        setStatus('unknown')
        schedule()
      }

      ws.onerror = () => {
        // onclose will fire next
      }
    }

    const schedule = () => {
      if (cancelled) return
      const delay = backoffRef.current
      backoffRef.current = Math.min(delay * 2, 8000)
      timer = setTimeout(connect, delay)
    }

    connect()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      ws?.close()
    }
  }, [url])

  return { agentDown, status, pushedMessages, connected }
}

export function useCopyDisconnect(): (text: string) => Promise<boolean> {
  return useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }, [])
}
