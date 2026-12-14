import { createContext, useContext } from 'react'
import type { UIMessage } from 'ai'
import type { BlipData } from './draw/blip'
import type { Token } from './pixel-common'
import type {
  BarPosition,
  BugReportConfig,
  CommentPayload,
  EditPayload,
  Recording,
  PixelState,
  StrokePoint,
  Task,
} from './types'

export interface ResolvedBarConfig {
  always: boolean
  position: BarPosition
  opacity: number
}

export interface RectShape {
  x: number
  y: number
  width: number
  height: number
}

export interface RectFlash extends RectShape {
  id: number
}

/** A freehand stroke (Cmd+drag), as client-coord points. */
export interface StrokeShape {
  points: StrokePoint[]
}

/** A committed stroke (keyed for rendering). Visible until Cmd is released. */
export interface Stroke extends StrokeShape {
  id: number
}

/** Extras a save caller can hand the provider. */
export interface SaveOptions {
  /**
   * What the error toast's Resend should run if this save fails. Defaults to
   * re-posting the same payload; callers that do more than post on success
   * (clearing history, leaving edit/comment mode) pass their whole save flow so
   * Resend behaves exactly like pressing Save again.
   */
  retry?: () => void
}

/** Internal context shared between the provider, the overlay, and the public hook. */
export interface PixelContextValue {
  state: PixelState
  start: () => void
  stop: () => void
  pause: () => void
  resume: () => void
  cancel: () => void
  toggle: () => void
  /**
   * Edit mode. Mutually exclusive with recording and comment mode — entering
   * one exits/hides the others.
   */
  editing: boolean
  enterEdit: () => void
  exitEdit: () => void
  toggleEdit: () => void
  /** Persist a batch of edit-mode changes to the sink (Save). Rejects on failure
   *  so the caller can keep the user in edit mode. No-op sink → rejects. */
  saveEdits: (payload: EditPayload, opts?: SaveOptions) => Promise<{ id: string }>
  /**
   * Comment mode. Mutually exclusive with recording and edit mode — entering
   * one exits/hides the others.
   */
  commenting: boolean
  enterComment: () => void
  exitComment: () => void
  toggleComment: () => void
  /** Persist a batch of comments to the sink (Save). Rejects on failure so the
   *  caller can keep the user in comment mode. No-op sink → rejects. */
  saveComments: (payload: CommentPayload, opts?: SaveOptions) => Promise<{ id: string }>
  /** Live interaction mode: true = clicks pass through to the page. */
  passthrough: boolean
  setPassthrough: (v: boolean) => void
  /** Resolved floating-bar appearance config. */
  bar: ResolvedBarConfig
  lastRecording: Recording | null
  /** Human-readable message when the last save to the sink failed; null otherwise. */
  saveError: string | null
  /** True while a save (or resend) is in flight. */
  saving: boolean
  /** Re-attempt whichever save last failed — recording, edits, or comments.
   *  No-op if none. */
  resend: () => void
  /** Recordings the server is tracking (polled). Empty if none or polling is off. */
  tasks: Task[]
  /** True when the last task poll failed — the server appears to be unreachable. */
  serverDown: boolean
  /**
   * Base URL of `@getpixel/agent` when `config.agent` is set; null otherwise.
   * Drives the AI bar button and bottom Agent pane.
   */
  agentUrl: string | null
  /** Whether the agent pane is open. */
  agentOpen: boolean
  toggleAgent: () => void
  /** True when the agent WebSocket/health check failed (only when agentUrl is set). */
  agentDown: boolean
  /** Agent turn status from the WebSocket (`idle` / `busy` / `unknown`). */
  agentStatus: 'idle' | 'busy' | 'unknown'
  /** Whether the agent WebSocket is currently open. */
  agentConnected: boolean
  /** In-memory messages pushed by the agent (task turns); PoC, not persisted. */
  agentMessages: UIMessage[]
  /** Reveal a recording's folder in the OS file manager (no-op if the sink can't). */
  openTask: (id: string) => void
  /** The project's design tokens, fetched from the sink (GET /tokens). Empty when
   *  the sink can't fetch or none are detected. Feeds the design-pane pickers and
   *  the on-canvas drag snap-to-token. */
  designTokens: Token[]
  /** Bug-report config (endpoint + static meta), or null when not configured —
   *  the "Report a bug" button only renders when this is set. */
  bugReport: BugReportConfig | null
  /** Whether first-run onboarding is enabled (config.onboarding !== false). */
  onboarding: boolean
  /** Active radar blips (overlay-only concern). */
  blips: BlipData[]
  removeBlip: (id: number) => void
  /** The rectangle currently being dragged, if any. */
  dragRect: RectShape | null
  /** Completed rectangles fading out. */
  rectFlashes: RectFlash[]
  removeRectFlash: (id: number) => void
  /** The freehand stroke currently being drawn (Cmd+drag), if any. */
  drawStroke: StrokeShape | null
  /** Committed strokes, kept visible until the Cmd key is released. */
  drawStrokes: Stroke[]

  // --- Time travel (pixel-react state history) ---------------------------
  /** Whether the state-history (time-travel) pane is open. */
  timeTravel: boolean
  /** Open/close the time-travel pane. Closing while frozen resumes live. */
  toggleTimeTravel: () => void
  /** Captured app-state frames (id + timestamp), oldest → newest. Empty unless
   *  the app routes its `react` through pixel-react (dev alias — see README). */
  stateFrames: StateFrameMeta[]
  /** Index of the frozen frame in `stateFrames`, or null when live. */
  frozenIndex: number | null
  /** Freeze the app to the frame at `index` (time-travel). */
  gotoState: (index: number) => void
  /** Step to the previous / next captured frame (freezing if live). */
  stepStateBack: () => void
  stepStateForward: () => void
  /** Leave time-travel: resume the pre-freeze live state and keep capturing. */
  cancelTimeTravel: () => void
  /** Resume live and close the state-history pane. */
  resumeLive: () => void
}

/** Lightweight frame descriptor for the states list UI. */
export interface StateFrameMeta {
  id: number
  at: number
}

export const PixelContext = createContext<PixelContextValue | null>(null)

export function usePixelContext(): PixelContextValue {
  const ctx = useContext(PixelContext)
  if (!ctx) {
    throw new Error('Pixel components must be used within <PixelProvider>')
  }
  return ctx
}
