import { homedir } from 'node:os'
import { HarnessAgent, getHarnessErrorMessage } from '@ai-sdk/harness/agent'
import { createClaudeCode } from '@ai-sdk/harness-claude-code'
import { createCursor } from '@ai-sdk/harness-cursor'
import {
  claimNext,
  finish,
  getExistingWorking,
  reapStaleTasks,
  resolveRoot,
  type Claimed,
} from '@getpixel/server/dropbox'
import { createLocalSandboxSession } from 'ai-sandbox-local'
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  toUIMessageStream,
  type UIMessage,
} from 'ai'
import type { AgentConfig } from './config.js'
import type { AgentStatus, WsServerMessage } from './protocol.js'
import { buildTaskPrompt } from './prompt.js'

type Listener = (msg: WsServerMessage) => void

export class AgentRuntime {
  private status: AgentStatus = 'idle'
  /** Separate from `status` so TS doesn't narrow after `await` on the turn lock. */
  private locked = false
  private messages: UIMessage[] = []
  private listeners = new Set<Listener>()
  private harnessAgent!: HarnessAgent
  private session!: Awaited<ReturnType<HarnessAgent['createSession']>>
  private sandboxSession!: Awaited<ReturnType<typeof createLocalSandboxSession>>
  private running = false
  private turn: Promise<void> = Promise.resolve()

  constructor(private readonly config: AgentConfig) {}

  getStatus(): AgentStatus {
    return this.status
  }

  getMessages(): UIMessage[] {
    return this.messages
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    listener({ type: 'status', status: this.status })
    if (this.messages.length > 0) {
      listener({ type: 'messages', messages: this.messages })
    }
    return () => this.listeners.delete(listener)
  }

  private broadcast(msg: WsServerMessage): void {
    for (const l of this.listeners) {
      try {
        l(msg)
      } catch {
        /* ignore listener errors */
      }
    }
  }

  private setStatus(status: AgentStatus): void {
    this.status = status
    this.broadcast({ type: 'status', status })
  }

  private pushMessages(next: UIMessage[]): void {
    this.messages = next
    this.broadcast({ type: 'messages', messages: this.messages })
  }

  async start(): Promise<void> {
    const harness =
      this.config.harness === 'cursor'
        ? createCursor({ auth: 'auto' })
        : createClaudeCode({ auth: 'auto' })

    this.harnessAgent = new HarnessAgent({
      harness,
      model: this.config.model,
      instructions:
        "You are Pixel's coding agent. Apply visual edits, comments, and spoken briefs to this repository. Prefer design tokens; keep diffs small.",
      sandboxConfig: { workDir: '.' },
      permissionMode: 'allow-all',
    })

    this.sandboxSession = await createLocalSandboxSession({
      workingDirectory: this.config.projectDir,
      homeDirectory: homedir(),
    })
    // ai-sandbox-local's session type can lag HarnessAgent's NetworkSandboxSession
    // interface (stat/listDirectory/deleteFile). Runtime-compatible; cast for TS.
    this.session = await this.harnessAgent.createSession({
      sessionId: 'pixel-agent',
      sandboxSession: this.sandboxSession as never,
    })

    this.running = true
    void this.claimLoop()
  }

  async stop(): Promise<void> {
    this.running = false
    try {
      await this.session?.destroy()
    } catch {
      /* ignore */
    }
    try {
      await this.sandboxSession?.destroy()
    } catch {
      /* ignore */
    }
  }

  private async claimLoop(): Promise<void> {
    const root = resolveRoot()
    while (this.running) {
      if (this.locked) {
        await sleep(200)
        continue
      }
      try {
        await reapStaleTasks(root)
        const claimed = getExistingWorking(root) ?? (await claimNext(root))
        if (!claimed) {
          await sleep(1000)
          continue
        }
        const ran = await this.runExclusive(() => this.runTask(claimed))
        if (!ran) await sleep(200)
      } catch (err) {
        console.error('[pixel-agent] claim loop error:', err)
        await sleep(2000)
      }
    }
  }

  /** Acquire an exclusive turn. Returns false if already busy (no queueing). */
  private async runExclusive(fn: () => Promise<void>): Promise<boolean> {
    if (this.locked) return false
    let release!: () => void
    const prev = this.turn
    this.turn = new Promise<void>((r) => {
      release = r
    })
    await prev
    if (this.locked) {
      release()
      return false
    }
    this.locked = true
    this.setStatus('busy')
    try {
      await fn()
      return true
    } finally {
      this.locked = false
      this.setStatus('idle')
      release()
    }
  }

  private async runTask(claimed: Claimed): Promise<void> {
    const { kind, prompt } = buildTaskPrompt(claimed.dir)
    this.broadcast({ type: 'task', id: claimed.id, kind })
    console.log(`[pixel-agent] task ${claimed.id} (${kind}) — ${claimed.dir}`)

    const userMsg: UIMessage = {
      id: `task-user-${claimed.id}`,
      role: 'user',
      parts: [{ type: 'text', text: `[Pixel task ${claimed.id} · ${kind}]\n\n${prompt}` }],
    }
    const assistantId = `task-assistant-${claimed.id}`
    this.pushMessages([...this.messages, userMsg])

    try {
      const result = await this.harnessAgent.stream({
        session: this.session,
        prompt,
      })

      let assistantText = ''
      for await (const part of result.stream) {
        if (part.type === 'text-delta') {
          assistantText += part.text
          const withoutAssistant = this.messages.filter((m) => m.id !== assistantId)
          this.pushMessages([
            ...withoutAssistant,
            {
              id: assistantId,
              role: 'assistant',
              parts: [{ type: 'text', text: assistantText }],
            },
          ])
        }
      }

      if (!assistantText.trim()) {
        this.pushMessages([
          ...this.messages.filter((m) => m.id !== assistantId),
          {
            id: assistantId,
            role: 'assistant',
            parts: [{ type: 'text', text: `(task ${claimed.id} finished with no text output)` }],
          },
        ])
      }

      await finish(resolveRoot(), claimed.id, {
        status: 'ok',
        summary: assistantText.slice(0, 500) || `Applied ${kind} task ${claimed.id}`,
      })
      console.log(`[pixel-agent] done ${claimed.id}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[pixel-agent] task ${claimed.id} failed:`, message)
      this.broadcast({ type: 'error', message })
      this.pushMessages([
        ...this.messages,
        {
          id: `task-error-${claimed.id}`,
          role: 'assistant',
          parts: [{ type: 'text', text: `Error: ${message}` }],
        },
      ])
      try {
        await finish(resolveRoot(), claimed.id, { status: 'error', message })
      } catch (finishErr) {
        console.error('[pixel-agent] finish failed:', finishErr)
      }
    }
  }

  /**
   * Handle a useChat POST. Returns a streaming Response, or null if busy
   * (caller should respond 409).
   */
  async handleChat(body: { id?: string; messages: UIMessage[] }): Promise<Response | null> {
    if (this.locked) return null

    let release!: () => void
    const prev = this.turn
    this.turn = new Promise<void>((r) => {
      release = r
    })
    await prev
    if (this.locked) {
      release()
      return null
    }
    this.locked = true
    this.setStatus('busy')

    const incoming = body.messages
    this.pushMessages(incoming)

    const self = this
    const unlock = () => {
      self.locked = false
      self.setStatus('idle')
      release()
    }

    return createUIMessageStreamResponse({
      stream: createUIMessageStream({
        execute: async ({ writer }) => {
          try {
            const modelMessages = await convertToModelMessages(incoming)
            const result = await self.harnessAgent.stream({
              session: self.session,
              messages: modelMessages,
            })
            writer.merge(
              toUIMessageStream({
                stream: result.stream,
                onError: getHarnessErrorMessage,
              }),
            )
          } finally {
            unlock()
          }
        },
        onError: (err) => {
          unlock()
          return getHarnessErrorMessage(err)
        },
      }),
    })
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}
