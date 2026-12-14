import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport, type UIMessage } from 'ai'
import { usePixelContext } from '../context'

const DOCK_BOTTOM = '280px'

function messageText(message: UIMessage): string {
  return message.parts
    .map((p) => (p.type === 'text' ? p.text : ''))
    .filter(Boolean)
    .join('')
}

/**
 * Bottom-docked AI panel: streams harness output via useChat + merges
 * task-pushed messages from the agent WebSocket (via provider).
 */
export function AgentPane() {
  const {
    toggleAgent,
    agentUrl,
    agentStatus,
    agentDown,
    agentConnected,
    agentMessages,
  } = usePixelContext()
  const url = agentUrl ?? undefined

  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--pixel-dock-bottom', DOCK_BOTTOM)
    return () => {
      root.style.removeProperty('--pixel-dock-bottom')
    }
  }, [])

  const transport = useMemo(
    () =>
      url
        ? new DefaultChatTransport({
            api: `${url.replace(/\/$/, '')}/api/chat`,
          })
        : undefined,
    [url],
  )

  const { messages, setMessages, sendMessage, status, error } = useChat({
    id: 'pixel-agent',
    transport,
  })

  // Merge task-pushed transcript when the agent broadcasts (PoC: replace).
  useEffect(() => {
    if (agentMessages.length === 0) return
    setMessages(agentMessages)
  }, [agentMessages, setMessages])

  const [input, setInput] = useState('')
  const chatBusy = status === 'submitted' || status === 'streaming'
  const agentBusy = agentStatus === 'busy' || chatBusy
  const canSend =
    Boolean(url) && agentConnected && !agentBusy && !agentDown && input.trim().length > 0

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const text = input.trim()
    if (!text || !canSend) return
    setInput('')
    void sendMessage({ text })
  }

  return (
    <div className="pixel-pane pixel-pane-bottom" aria-label="Pixel agent pane">
      <div className="pixel-pane-head">
        <div className="pixel-pane-title">Agent</div>
        <span
          className={`pixel-agent-status${agentBusy ? ' busy' : agentConnected ? ' idle' : ' down'}`}
          title={agentDown ? 'Disconnected' : agentBusy ? 'Busy' : 'Idle'}
        >
          {agentDown ? 'offline' : agentBusy ? 'busy' : 'idle'}
        </span>
        <button
          type="button"
          className="pixel-pane-close"
          aria-label="Close agent pane"
          onClick={toggleAgent}
        >
          ×
        </button>
      </div>
      <div className="pixel-pane-body pixel-agent-body">
        {messages.length === 0 ? (
          <div className="pixel-pane-empty">
            Save an edit, leave a comment, or record a brief — the agent picks it up automatically.
            You can also chat here when it is idle.
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`pixel-agent-msg role-${m.role}`}>
              <strong>{m.role === 'user' ? 'You' : 'Agent'}</strong>
              <div className="pixel-agent-msg-text">{messageText(m)}</div>
            </div>
          ))
        )}
        {error && <div className="pixel-agent-error">{error.message}</div>}
      </div>
      <form className="pixel-agent-composer" onSubmit={onSubmit}>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            agentDown
              ? 'Agent offline…'
              : agentBusy
                ? 'Agent is busy…'
                : 'Message the agent…'
          }
          disabled={agentDown || agentBusy || !agentConnected}
          aria-label="Message the agent"
        />
        <button type="submit" disabled={!canSend}>
          Send
        </button>
      </form>
    </div>
  )
}
