import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from 'react'
import { createPortal } from 'react-dom'
import { usePixelContext } from './context'
import { Blip } from './draw/blip'
import { DragRect, RectFlashView } from './draw/rect'
import { DrawStroke } from './draw/stroke'
import { DesignPane } from './DesignPane'
import { ElementsPane } from './ElementsPane'
import { StatesPane } from './StatesPane'
import { Selection } from './Selection'
import { SelectionProvider } from './selection/selection-store'
import { EditHistoryProvider, useEditHistory, type EditEntry } from './edit/edit-history'
import { setEditActionHandlers } from './edit/edit-actions'
import { drainPendingChanges, hasPendingChanges } from './edit/change-reporter'
import { buildEditPayload } from './edit/edit-payload'
import { TokensProvider } from './tokens-context'
import { Onboarding } from './onboarding/Onboarding'
import { useContainEvents } from './useContainEvents'
import { startBugRecording, uploadBugReport, type BugRecording } from './bug-report'
import { ConfirmDialog } from './comments/ConfirmDialog'
import {
  CommentLayer,
  draftsToPayload,
  type CommentDraft,
} from './comments/CommentLayer'
import { setCommentActionHandlers } from './comments/comment-actions'
import { AgentPane } from './agent/AgentPane'
import {
  buildDisconnectCopy,
  disconnectLabel,
  type DisconnectTarget,
} from './agent/disconnect-copy'
import { useCopyDisconnect } from './agent/use-agent-connection'
import type { BarPosition, Task, TaskStatus } from './types'

export interface OverlayProps {
  /** Extra class applied to the overlay root. */
  className?: string
}

function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

const ICONS = {
  record: 'M12 7a5 5 0 100 10 5 5 0 000-10z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  resume: 'M7 5l12 7-12 7z',
  stop: 'M6 6h12v12H6z',
  cancel: 'M6 6l12 12M18 6L6 18',
  minimize: 'M6 12h12',
  expand: 'M12 6v12M6 12h12',
  mouse: 'M5 2 L5 19 L9.5 14.5 L12.5 20 L14.5 19 L11.5 13.5 L18 13 Z',
  edit: 'M17 3a2.83 2.83 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z',
  // Microphone — a screen recording (voice + clicks).
  mic: 'M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4',
  // Floppy-disk "save": outer body + 5px corner, the label slot, the slider.
  save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
  // History clock (edit log): a counter-clockwise arc with a clock hand.
  editLog: 'M3.5 9 A 8 8 0 1 0 6.2 4.2 M3.5 4.5 V9 H8 M12 8.5 V12.5 L15 14.3',
  // Time-travel (state history): a rewind clock — counter-clockwise arc + hand.
  timeTravel: 'M3.5 9 A 8 8 0 1 0 6.2 4.2 M3.5 4.5 V9 H8 M12 8 V12.5 L15.5 14.5',
  // Chevrons for stepping between states.
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronRight: 'M9 6l6 6-6 6',
  // Undo / redo: arrowhead + a curved arc back the other way.
  undo: 'M9 6 L4 11 L9 16 M4 11 H13 A5 5 0 1 1 13 21 H9',
  redo: 'M15 6 L20 11 L15 16 M20 11 H11 A5 5 0 1 0 11 21 H15',
  // Speech-bubble comment tool (and changelog kind glyph).
  comment: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  // Bug (Lucide "bug"): body + legs + antennae.
  bug: 'm8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3.003 3.003 0 1 1 6 0v1M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4',
  check: 'M5 12l5 5L20 7',
  // Sparkles / AI agent.
  agent: 'M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3zM5 16l.9 2.1L8 19l-2.1.9L5 22l-.9-2.1L2 19l2.1-.9L5 16zM19 14l.7 1.7L21.4 16l-1.7.7L19 18.4l-.7-1.7L16.6 16l1.7-.7L19 14z',
}

const VERTICAL_POSITIONS = new Set(['center-left', 'center-right'])

function IconButton({
  icon,
  label,
  onClick,
  stroke,
  tint,
  tour,
}: {
  icon: keyof typeof ICONS
  label: string
  onClick: () => void
  stroke?: boolean
  tint?: string
  /** `data-pixel-tour` anchor so onboarding callouts can point at this button. */
  tour?: string
}) {
  return (
    <button
      type="button"
      className="pixel-rec-btn"
      title={label}
      aria-label={label}
      onClick={onClick}
      style={tint ? { color: tint } : undefined}
      data-pixel-tour={tour}
    >
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
        <path
          d={ICONS[icon]}
          fill={stroke ? 'none' : 'currentColor'}
          stroke={stroke ? 'currentColor' : 'none'}
          strokeWidth={stroke ? 2.2 : 0}
          strokeLinecap="round"
        />
      </svg>
    </button>
  )
}

/**
 * Mouse-tool toggle — a cursor glyph; active (the default) means the mouse tool
 * is on: the page is inert and Pixel owns pointer input. Off = clicks pass
 * through to the real app. Also bound to the `M` key. The tooltip is
 * mode-specific (recording draws rectangles; edit mode selects & edits).
 */
function MouseToolToggle({
  on,
  onToggle,
  titleOn = 'Mouse tool ON — draw rectangles, page inert (M)',
  titleOff = 'Mouse tool OFF — clicks pass through to the page (M)',
  tour,
}: {
  on: boolean
  onToggle: () => void
  titleOn?: string
  titleOff?: string
  /** `data-pixel-tour` anchor for onboarding callouts. */
  tour?: string
}) {
  return (
    <button
      type="button"
      className={`pixel-rec-btn pixel-rec-tool${on ? ' active' : ''}`}
      title={on ? titleOn : titleOff}
      aria-label="Mouse tool"
      aria-pressed={on}
      onClick={onToggle}
      data-pixel-tour={tour}
    >
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
        <path d={ICONS.mouse} fill="currentColor" />
      </svg>
    </button>
  )
}

const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: 'Pending',
  executing: 'Executing',
  done: 'Done',
  error: 'Error',
}

/** A recording is "active" (worth a badge count) while pending or executing. */
function isActive(t: Task): boolean {
  return t.status === 'pending' || t.status === 'executing'
}

/** Epoch ms parsed from an id like `20260621-151254-644-rand`, or null. */
function parseIdTime(id: string): number | null {
  const m = id.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/)
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m
  return new Date(+y, +mo - 1, +d, +h, +mi, +s).getTime()
}

/** Human timestamp like `7.12.26 10:15:02` (D.M.YY HH:MM:SS, local time). */
function formatStamp(t: Task): string {
  const ms = t.createdAt ?? parseIdTime(t.id)
  if (ms == null) return t.id
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  const yy = String(d.getFullYear()).slice(2)
  return `${d.getDate()}.${d.getMonth() + 1}.${yy} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

/** Changelog row label: for comment/edit batches, surface the item count so a
 *  multi-pin Save reads as one batch (e.g. "3 comments") rather than a lone stamp. */
function formatTaskLabel(t: Task): string {
  const stamp = formatStamp(t)
  const n = t.eventCount
  if (n == null || n < 1) return stamp
  if (t.kind === 'comment') return n === 1 ? `1 comment · ${stamp}` : `${n} comments · ${stamp}`
  if (t.kind === 'edit') return n === 1 ? `1 edit · ${stamp}` : `${n} edits · ${stamp}`
  return stamp
}

/** Place the popup just outside the bar, on whichever side the bar is docked. */
function panelAnchor(position: BarPosition): CSSProperties {
  const gap = 10
  if (position.includes('right')) return { right: `calc(100% + ${gap}px)`, top: 0 }
  if (position.includes('left')) return { left: `calc(100% + ${gap}px)`, top: 0 }
  if (position.startsWith('top')) return { top: `calc(100% + ${gap}px)`, right: 0 }
  return { bottom: `calc(100% + ${gap}px)`, right: 0 }
}

/** The bar button that surfaces task status — a count badge, or an error sign. */
function TaskIndicator({
  activeCount,
  serverDown,
  open,
  onClick,
}: {
  activeCount: number
  serverDown: boolean
  open: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={
        'pixel-rec-btn pixel-rec-tasks' +
        (serverDown ? ' error' : '') +
        (open ? ' active' : '')
      }
      title={serverDown ? 'Pixel server unreachable — click for details' : 'Task log'}
      aria-label={serverDown ? 'Pixel server unreachable' : 'Task log'}
      onClick={onClick}
      data-pixel-tour="changelog"
    >
      {serverDown ? (
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
          <path
            d="M12 4 L21.5 20 L2.5 20 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M12 10v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="17" r="1" fill="currentColor" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
          <path
            d="M9 6h11M9 12h11M9 18h11"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="4.5" cy="6" r="1.3" fill="currentColor" />
          <circle cx="4.5" cy="12" r="1.3" fill="currentColor" />
          <circle cx="4.5" cy="18" r="1.3" fill="currentColor" />
        </svg>
      )}
      {!serverDown && activeCount > 0 && (
        <span className="pixel-rec-badge">{activeCount}</span>
      )}
    </button>
  )
}

/**
 * Edit-mode toggle — the pencil. Active (the default-off) means edit mode is on.
 * Composes with recording: you can edit and record at once (§4.3). Also bound to
 * double-tap Enter (enter) / Esc (exit).
 */
/** One-line summary of a history entry for the edit-log list. */
function summarizeEntry(entry: EditEntry): string {
  const c = entry.changes[0]
  if (!c) return entry.label || 'edit'
  const label = entry.label || c.name || c.kind
  if (entry.changes.length > 1) return `${label} · ${entry.changes.length} changes`
  const short = (s: string) => (s.length > 16 ? `${s.slice(0, 15)}…` : s)
  if (c.kind === 'text') return `text: “${short(c.after)}”`
  if (c.kind === 'move') return 'reorder'
  // Structural edits carry no value — the label ('delete' / 'duplicate') says it all.
  if (c.kind === 'insert' || c.kind === 'remove') return label
  return `${label}: ${short(c.after || '—')}`
}

/**
 * Edit-log button + popup: a history clock icon (shown only while editing) that
 * opens a list of every change in the current session — applied ones highlighted,
 * undone (redoable) ones dimmed — with undo/redo controls in the header. Clicking
 * a row jumps the history pointer there (`goto`). Rendered inside the bar so it's
 * event-contained; the popup anchors to the bar via `panelAnchor` (a static
 * wrapper keeps the bar as the positioning context).
 */
function EditLog() {
  const { entries, pointer, undo, redo, goto, canUndo, canRedo } = useEditHistory()
  const { bar } = usePixelContext()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLSpanElement>(null)

  // Close on a click outside the log (bar containment means in-bar clicks don't
  // reach `window`, so this only fires for page/pane clicks).
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  const navBtn = (icon: keyof typeof ICONS, label: string, onClick: () => void, disabled: boolean) => (
    <button
      type="button"
      className="pixel-editlog-nav-btn"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
        <path d={ICONS[icon]} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )

  return (
    <span ref={rootRef} style={{ display: 'inline-flex' }}>
      <button
        type="button"
        className={`pixel-rec-btn${open ? ' active' : ''}`}
        title="Change history"
        aria-label="Change history"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        data-pixel-tour="history"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
          <path d={ICONS.editLog} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="pixel-editlog" style={panelAnchor(bar.position)} role="dialog" aria-label="Change history">
          <div className="pixel-editlog-head">
            <span>Changes</span>
            <span className="pixel-editlog-nav">
              {navBtn('undo', 'Undo (⌘Z)', undo, !canUndo)}
              {navBtn('redo', 'Redo (⇧⌘Z)', redo, !canRedo)}
            </span>
          </div>
          {entries.length === 0 ? (
            <div className="pixel-editlog-empty">No changes yet.</div>
          ) : (
            <ul className="pixel-editlog-list">
              {entries.map((entry, i) => (
                <li
                  key={i}
                  className={
                    'pixel-editlog-item' +
                    (i > pointer ? ' undone' : '') +
                    (i === pointer ? ' current' : '')
                  }
                >
                  <button
                    type="button"
                    className="pixel-editlog-row"
                    title={i > pointer ? 'Redo to here' : 'Undo to here'}
                    onClick={() => goto(i)}
                  >
                    <span className="pixel-editlog-num">{i + 1}</span>
                    <span className="pixel-editlog-label">{summarizeEntry(entry)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </span>
  )
}

/**
 * Edit-mode bar controls: Save (diskette) + Cancel (X). Save persists the change
 * batch through the sink (→ dropbox → the agent picks it up like a recording)
 * and exits, leaving the edits applied; Cancel reverts every change and exits.
 * Both are also bound to keys — double-Enter (Save) / Esc (Cancel) — via the
 * edit-actions bridge registered here, so the shortcuts and the buttons run the
 * exact same logic. Lives inside EditHistoryProvider so it can read the batch.
 */
function EditControls() {
  const history = useEditHistory()
  const { saveEdits, exitEdit, saving } = usePixelContext()
  const [confirmOpen, setConfirmOpen] = useState(false)

  // Lets the failure toast's Resend re-run this same flow (see below).
  const saveRef = useRef<() => void>(() => {})

  const save = useCallback(async () => {
    // Fold any in-flight (debounced) edit into the batch so a change made just
    // before hitting Save is still sent — and can't fire a stray late commit
    // after exit. (Cancel's revert handles the same window the other way.)
    const drained = drainPendingChanges()
    const batch = drained.length ? [...history.batch, { changes: drained, label: 'edit' }] : history.batch
    if (batch.length === 0) {
      // Nothing to persist — but still reset history so an undone-but-redoable
      // tail from this session can't be redone in the next one.
      history.clear()
      exitEdit()
      return
    }
    try {
      // Resend runs the whole flow again rather than just re-posting, so a
      // recovered save exits edit mode and clears history exactly as a
      // first-try Save would.
      await saveEdits(buildEditPayload(batch), { retry: () => saveRef.current() })
      // Reset undo/redo: the batch has gone to the agent, so these edits must
      // not be undoable in a later session (we'd be reverting work already sent).
      // The edits stay applied in the live DOM; the agent rewrites source.
      history.clear()
      exitEdit()
    } catch {
      // Stay in edit mode — the provider already surfaced the error. Draining
      // took the in-flight edit out of the reporter, so commit it as an entry;
      // otherwise it would vanish from the batch a Resend (or a second Save)
      // sends, even though it's still applied on the page.
      if (drained.length) history.commit(drained, 'edit')
    }
  }, [history, saveEdits, exitEdit])
  saveRef.current = () => void save()

  const discardAndExit = useCallback(() => {
    history.discard() // revert the live DOM, then exit
    exitEdit()
  }, [history, exitEdit])

  const cancel = useCallback(() => {
    // Confirm only when there's something to lose (committed or still debouncing).
    if (history.batch.length > 0 || history.canUndo || hasPendingChanges()) {
      setConfirmOpen(true)
      return
    }
    discardAndExit()
  }, [history.batch.length, history.canUndo, discardAndExit])

  // Bridge the same actions to the provider's double-Enter / Esc shortcuts.
  useEffect(() => {
    setEditActionHandlers({ save: () => void save(), cancel })
    return () => setEditActionHandlers(null)
  }, [save, cancel])

  // Count of applied edits that Save will send (one per history entry / gesture).
  const n = history.batch.length
  const saveLabel =
    n === 0 ? 'Save' : n === 1 ? 'Save 1 edit' : `Save ${n} edits`

  return (
    <>
      <button
        type="button"
        className="pixel-rec-btn pixel-rec-save"
        title={`${saveLabel} (double-tap Enter)`}
        aria-label={saveLabel}
        onClick={() => void save()}
        disabled={saving}
        data-pixel-tour="save"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
          <path
            d={ICONS.save}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {n > 0 && <span className="pixel-rec-save-count">{n}</span>}
      </button>
      <button
        type="button"
        className="pixel-rec-btn"
        title="Cancel (Esc)"
        aria-label="Cancel"
        onClick={cancel}
        data-pixel-tour="cancel-edit"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
          <path
            d={ICONS.cancel}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {confirmOpen && (
        <ConfirmDialog
          title="Discard unsaved edits?"
          message="Your in-progress edits will be reverted."
          onConfirm={() => {
            setConfirmOpen(false)
            discardAndExit()
          }}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </>
  )
}

function CommentToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`pixel-rec-btn${on ? ' active' : ''}`}
      title={on ? 'Exit comment mode (Esc)' : 'Comment'}
      aria-label="Comment"
      aria-pressed={on}
      onClick={onToggle}
      data-pixel-tour="comment"
    >
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
        <path
          d={ICONS.comment}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}

/**
 * Comment-mode bar controls + pin layer. Save posts the draft batch; Cancel
 * confirms when any pins exist, then discards and exits.
 */
function CommentControls() {
  const { saveComments, exitComment, saving, passthrough } = usePixelContext()
  const [drafts, setDrafts] = useState<CommentDraft[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts

  // Lets the failure toast's Resend re-run this same flow (see below).
  const saveRef = useRef<() => void>(() => {})

  const save = useCallback(async () => {
    const comments = draftsToPayload(draftsRef.current)
    if (comments.length === 0) {
      exitComment()
      return
    }
    try {
      // Resend re-runs the whole flow, so a recovered save also drops the pins
      // and leaves comment mode the way a first-try Save would.
      await saveComments(
        {
          url: typeof location !== 'undefined' ? location.href : '',
          createdAt: Date.now(),
          comments,
        },
        { retry: () => saveRef.current() },
      )
      setDrafts([])
      exitComment()
    } catch {
      /* stay in comment mode — provider surfaced the error */
    }
  }, [saveComments, exitComment])
  saveRef.current = () => void save()

  const discardAndExit = useCallback(() => {
    setDrafts([])
    exitComment()
  }, [exitComment])

  const cancel = useCallback(() => {
    if (draftsRef.current.length > 0) {
      setConfirmOpen(true)
      return
    }
    discardAndExit()
  }, [discardAndExit])

  useEffect(() => {
    setCommentActionHandlers({ save: () => void save(), cancel })
    return () => setCommentActionHandlers(null)
  }, [save, cancel])

  const n = drafts.filter((d) => d.body.trim()).length
  const saveLabel =
    n === 0 ? 'Save comments' : n === 1 ? 'Save 1 comment' : `Save ${n} comments`

  return (
    <>
      <button
        type="button"
        className="pixel-rec-btn pixel-rec-save"
        title={`${saveLabel} — sends every pin to the agent as one batch`}
        aria-label={saveLabel}
        onClick={() => void save()}
        disabled={saving || n === 0}
        data-pixel-tour="save"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
          <path
            d={ICONS.save}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {n > 0 && <span className="pixel-rec-save-count">{n}</span>}
      </button>
      <button
        type="button"
        className="pixel-rec-btn"
        title="Cancel (Esc)"
        aria-label="Cancel"
        onClick={cancel}
        data-pixel-tour="cancel-comment"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
          <path
            d={ICONS.cancel}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <CommentLayer drafts={drafts} onChange={setDrafts} active={!passthrough} />
      {confirmOpen && (
        <ConfirmDialog
          title={drafts.length === 1 ? 'Discard 1 comment?' : `Discard ${drafts.length} comments?`}
          message="Your pinned comments will be thrown away."
          onConfirm={() => {
            setConfirmOpen(false)
            discardAndExit()
          }}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </>
  )
}

function EditToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`pixel-rec-btn${on ? ' active' : ''}`}
      title={on ? 'Exit edit mode (Esc)' : 'Edit (double-tap Enter)'}
      aria-label="Edit"
      aria-pressed={on}
      onClick={onToggle}
      data-pixel-tour="edit"
    >
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
        <path
          d={ICONS.edit}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}

/**
 * Time-travel toggle — the rewind clock, sitting just below Edit in the bar.
 * Opens the state-history pane (pixel-react); it does not freeze on its own
 * (that's the pane's list / chevrons). Closing it resumes live capture.
 */
function TimeTravelToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`pixel-rec-btn${on ? ' active' : ''}`}
      title={on ? 'Close state history' : 'State history — time travel'}
      aria-label="State history"
      aria-pressed={on}
      onClick={onToggle}
      data-pixel-tour="time-travel"
    >
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
        <path
          d={ICONS.timeTravel}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}

/** Opens the bottom agent chat pane (`@getpixel/agent`). */
function AgentToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`pixel-rec-btn${on ? ' active' : ''}`}
      title={on ? 'Close agent' : 'Pixel agent'}
      aria-label="Pixel agent"
      aria-pressed={on}
      onClick={onToggle}
      data-pixel-tour="agent"
    >
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
        <path d={ICONS.agent} fill="currentColor" />
      </svg>
    </button>
  )
}

/**
 * "Report a bug" button (bug icon) — records the screen + mic via getDisplayMedia
 * and uploads it (with a metadata sidecar: url, browser, console errors) to the
 * configured Vercel Blob token route. Only renders when `config.bugReport` is
 * set. Self-contained: it doesn't touch the pixel/edit state machine.
 */
function BugButton() {
  const { bugReport } = usePixelContext()
  const [phase, setPhase] = useState<'idle' | 'recording' | 'uploading' | 'sent' | 'error'>('idle')
  const recRef = useRef<BugRecording | null>(null)

  const finalize = useCallback(async () => {
    const rec = recRef.current
    if (!rec || !bugReport) return
    recRef.current = null
    setPhase('uploading')
    try {
      const blob = await rec.blob
      await uploadBugReport(blob, { endpoint: bugReport.endpoint, startedAt: rec.startedAt, meta: bugReport.meta })
      setPhase('sent')
      window.setTimeout(() => setPhase((p) => (p === 'sent' ? 'idle' : p)), 2500)
    } catch (err) {
      console.error('[pixel] bug report upload failed', err)
      setPhase('error')
      window.setTimeout(() => setPhase((p) => (p === 'error' ? 'idle' : p)), 3500)
    }
  }, [bugReport])

  const start = useCallback(async () => {
    try {
      const rec = await startBugRecording()
      recRef.current = rec
      rec.onEnded(() => void finalize()) // browser's own "Stop sharing"
      setPhase('recording')
    } catch {
      setPhase('idle') // user cancelled / denied the screen-share prompt
    }
  }, [finalize])

  const stop = useCallback(() => {
    recRef.current?.stop()
    void finalize()
  }, [finalize])

  if (!bugReport) return null

  const tint = phase === 'sent' ? '#4ade80' : phase === 'error' ? '#f87171' : undefined
  const title =
    phase === 'uploading'
      ? 'Sending bug report…'
      : phase === 'sent'
        ? 'Bug report sent'
        : phase === 'error'
          ? 'Bug report failed — try again'
          : 'Report a bug (records your screen)'

  const button =
    phase === 'recording' ? (
      <button
        type="button"
        className="pixel-rec-btn pixel-bug-recording"
        title="Stop & send bug report"
        aria-label="Stop bug recording"
        onClick={stop}
      >
        <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
          <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
        </svg>
      </button>
    ) : (
      <button
        type="button"
        className="pixel-rec-btn"
        title={title}
        aria-label="Report a bug"
        onClick={() => void start()}
        disabled={phase === 'uploading'}
        style={tint ? { color: tint } : undefined}
      >
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
          <path
            d={phase === 'sent' ? ICONS.check : ICONS.bug}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    )

  // A bottom-center toast for the upload outcome (auto-dismisses via the phase
  // reset timers above; sent/error also get a manual dismiss).
  const showToast = phase === 'uploading' || phase === 'sent' || phase === 'error'
  const toastMsg =
    phase === 'uploading' ? 'Sending bug report…' : phase === 'sent' ? 'Bug report sent ✓' : 'Bug report failed — try again'
  const toast = showToast ? (
    <div className={`pixel-bug-toast ${phase}`} role="status" aria-live="polite">
      <span className="pixel-bug-toast-msg">{toastMsg}</span>
      {phase !== 'uploading' && (
        <button
          type="button"
          className="pixel-bug-toast-close"
          aria-label="Dismiss"
          onClick={() => setPhase('idle')}
        >
          ×
        </button>
      )}
    </div>
  ) : null

  return (
    <>
      {button}
      {toast}
    </>
  )
}

/** Leading glyph marking a changelog row as edit / recording / comment. */
function TaskKindIcon({ kind }: { kind: Task['kind'] }) {
  const k = kind === 'edit' ? 'edit' : kind === 'comment' ? 'comment' : 'recording'
  const label = k === 'edit' ? 'Saved edit' : k === 'comment' ? 'Comments' : 'Recording'
  const icon = k === 'edit' ? ICONS.edit : k === 'comment' ? ICONS.comment : ICONS.mic
  return (
    <span className={`pixel-tasks-kind ${k}`} title={label} aria-label={label}>
      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
        <path
          d={icon}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

/** Popup listing the recordings + saved edits the server is tracking, and their status. */
function TasksPanel({
  tasks,
  anchor,
  onOpen,
  panelRef,
}: {
  tasks: Task[]
  anchor: CSSProperties
  onOpen: (id: string) => void
  panelRef?: Ref<HTMLDivElement>
}) {
  return (
    <div
      ref={panelRef}
      className="pixel-tasks"
      style={anchor}
      role="dialog"
      aria-label="Changelog"
    >
      <div className="pixel-tasks-head">Changelog</div>
      {tasks.length === 0 ? (
        <div className="pixel-tasks-empty">Nothing yet.</div>
      ) : (
        <ul className="pixel-tasks-list">
          {tasks.map((t) => (
            <li key={t.id} className="pixel-tasks-item">
              <button
                type="button"
                className="pixel-tasks-open"
                title={`Open folder — ${t.id}`}
                onClick={() => onOpen(t.id)}
              >
                <span className="pixel-tasks-label">
                  <TaskKindIcon kind={t.kind} />
                  <span className="pixel-tasks-id">{formatTaskLabel(t)}</span>
                </span>
                <span className={`pixel-tasks-pill ${t.status}`}>{STATUS_LABEL[t.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The floating control bar — clickable (pointer-events:auto) over the page. */
function RecBar() {
  const {
    state,
    start,
    pause,
    resume,
    stop,
    cancel,
    editing,
    toggleEdit,
    commenting,
    toggleComment,
    timeTravel,
    toggleTimeTravel,
    agentUrl,
    agentOpen,
    toggleAgent,
    agentDown,
    passthrough,
    setPassthrough,
    bar,
    tasks,
    serverDown,
    openTask,
  } = usePixelContext()
  const recording = state === 'recording'
  const idle = state === 'idle'
  const [minimized, setMinimized] = useState(false)
  // Explicit dismiss — bar gone, but hotkeys (double Space / double Enter) stay live.
  const [hidden, setHidden] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const copyDisconnect = useCopyDisconnect()
  const containRef = useContainEvents<HTMLDivElement>(true) // bar also contains Esc
  const tasksPanelRef = useRef<HTMLDivElement | null>(null)

  const disconnectTarget: DisconnectTarget | null =
    serverDown && (agentDown || !agentUrl)
      ? 'both'
      : serverDown
        ? 'server'
        : agentUrl && agentDown
          ? 'agent'
          : null

  // Entering record / edit / comment closes the changelog — those modes hide
  // the indicator, and leaving it open under a mode switch is confusing.
  // Also re-surface a dismissed bar so hotkey-started sessions have controls.
  useEffect(() => {
    if (!idle || editing || commenting) {
      setPanelOpen(false)
      setHidden(false)
      setMinimized(false)
    }
  }, [idle, editing, commenting])

  // Any click outside the changelog panel (and its toggle) dismisses it.
  useEffect(() => {
    if (!panelOpen) return
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target
      if (!(t instanceof Node)) return
      if (tasksPanelRef.current?.contains(t)) return
      if (t instanceof Element && t.closest('.pixel-rec-tasks')) return
      setPanelOpen(false)
    }
    // Capture so we close even when another layer stops propagation later.
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [panelOpen])

  const activeCount = tasks.filter(isActive).length
  // The changelog indicator earns a slot only while **idle** — when there's
  // something to show (active tasks, a server error, or a popup the user
  // opened). While editing/commenting/recording it's hidden.
  const showIndicator =
    idle &&
    !editing &&
    !commenting &&
    (serverDown || (agentUrl && agentDown) || tasks.length > 0 || panelOpen)
  const indicator = showIndicator && (
    <TaskIndicator
      activeCount={activeCount}
      serverDown={Boolean(disconnectTarget)}
      open={panelOpen}
      onClick={() => setPanelOpen((o) => !o)}
    />
  )
  // The popup follows the live server state: the tasks list while connected, the
  // reused error toast (rendered by the caller) while the server is unreachable.
  const tasksPopup = panelOpen && !disconnectTarget && (
    <TasksPanel
      tasks={tasks}
      anchor={panelAnchor(bar.position)}
      onOpen={openTask}
      panelRef={tasksPanelRef}
    />
  )
  const serverDownToast = panelOpen && disconnectTarget && (
    <ErrorToast
      message={
        <>
          {disconnectLabel(disconnectTarget)}. Copy this prompt to your coding agent to start Pixel —
          the bar reconnects automatically.
        </>
      }
      actionLabel={copied ? 'Copied' : 'Copy'}
      onAction={() => {
        void copyDisconnect(buildDisconnectCopy(disconnectTarget)).then((ok) => {
          if (ok) {
            setCopied(true)
            window.setTimeout(() => setCopied(false), 2000)
          }
        })
      }}
    />
  )

  // Elapsed timer that only advances while actively recording.
  const [elapsed, setElapsed] = useState(0)
  const accRef = useRef(0)
  const lastTickRef = useRef(performance.now())
  useEffect(() => {
    if (idle) {
      accRef.current = 0
      setElapsed(0)
    }
    lastTickRef.current = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      if (recording) accRef.current += now - lastTickRef.current
      lastTickRef.current = now
      setElapsed(accRef.current)
    }, 250)
    return () => window.clearInterval(timer)
  }, [recording, idle])

  const vertical = VERTICAL_POSITIONS.has(bar.position)
  const cls =
    `pixel-rec pos-${bar.position}` +
    (vertical ? ' vertical' : '') +
    (idle ? ' idle' : recording ? '' : ' paused') +
    (editing ? ' editing' : '') +
    (commenting ? ' commenting' : '') +
    (minimized ? ' minimized' : '')

  if (hidden) return null

  if (minimized) {
    return (
      <div ref={containRef} className={cls} style={{ opacity: bar.opacity }}>
        {!idle && <span className="pixel-rec-dot" />}
        <IconButton icon="expand" label="Expand" onClick={() => setMinimized(false)} stroke />
        <IconButton
          icon="cancel"
          label="Hide bar"
          onClick={() => {
            setPanelOpen(false)
            setHidden(true)
          }}
          stroke
        />
      </div>
    )
  }

  return (
    <>
    <div ref={containRef} className={cls} style={{ opacity: bar.opacity }}>
      {/* Recording / edit / comment are mutually exclusive: each mode's bar
          hides the other two tools. Idle shows Rec + Edit + Comment together
          with no separator between Rec and Edit. */}
      {editing ? (
        <>
          {/* Primary actions first (Save / Cancel), then tools below. */}
          <span className="pixel-rec-edit-dot" />
          <span className="pixel-rec-time">Editing</span>
          <span className="pixel-rec-sep" />
          <EditControls />
          <span className="pixel-rec-sep" />
          <MouseToolToggle
            on={!passthrough}
            onToggle={() => setPassthrough(!passthrough)}
            titleOn="Mouse tool ON — select & edit, page inert (M)"
            titleOff="Mouse tool OFF — interact with the app (M)"
            tour="mouse"
          />
        </>
      ) : commenting ? (
        <>
          <span className="pixel-rec-comment-dot" />
          <span className="pixel-rec-time">Commenting</span>
          <span className="pixel-rec-sep" />
          <CommentControls />
        </>
      ) : (
        <>
          {idle ? (
            <button
              type="button"
              className="pixel-rec-record"
              title="Start recording (double-tap Space)"
              onClick={() => start()}
              data-pixel-tour="record"
            >
              <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
                <path d={ICONS.record} fill="#ef4444" />
              </svg>
              Rec
            </button>
          ) : (
            // Recording: Stop (finish/save) + Cancel lead; mouse tool + pause
            // sit in the tools section below.
            <>
              <button
                type="button"
                className="pixel-rec-record"
                title="Stop (double-tap Space)"
                aria-label="Stop"
                onClick={() => void stop()}
                data-pixel-tour="stop"
              >
                <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true" className="pixel-rec-stop-ind">
                  <rect x="6" y="6" width="12" height="12" rx="2" fill="#ef4444" />
                </svg>
                <span className="pixel-rec-time">
                  {recording ? 'REC' : 'PAUSED'} {formatElapsed(elapsed)}
                </span>
              </button>
              <IconButton icon="cancel" label="Cancel (Esc)" onClick={cancel} stroke tour="cancel" />
              <span className="pixel-rec-sep" />
              <MouseToolToggle
                on={!passthrough}
                onToggle={() => setPassthrough(!passthrough)}
                tour="mouse"
              />
              {recording ? (
                <IconButton icon="pause" label="Pause (Space)" onClick={pause} tour="pause" />
              ) : (
                <IconButton icon="resume" label="Resume (Space)" onClick={resume} tour="pause" />
              )}
            </>
          )}

          {/* No separator between Rec and Edit — tools sit as one group. */}
          {idle && <EditToggle on={false} onToggle={toggleEdit} />}
          {idle && <CommentToggle on={false} onToggle={toggleComment} />}
          {idle && <TimeTravelToggle on={timeTravel} onToggle={toggleTimeTravel} />}
          {idle && agentUrl && <AgentToggle on={agentOpen} onToggle={toggleAgent} />}
        </>
      )}

      {(editing || showIndicator) && (
        <>
          <span className="pixel-rec-sep" />
          {editing && <EditLog />}
          {indicator}
        </>
      )}

      <span className="pixel-rec-sep" />
      <BugButton />
      <IconButton
        icon="minimize"
        label="Minimize"
        onClick={() => {
          setPanelOpen(false)
          setMinimized(true)
        }}
        stroke
      />
      <IconButton
        icon="cancel"
        label="Hide bar"
        onClick={() => {
          setPanelOpen(false)
          setHidden(true)
        }}
        stroke
      />
      {tasksPopup}
    </div>
    {serverDownToast}
    </>
  )
}

/** A bottom-center alert toast with a single action button. */
function ErrorToast({
  message,
  actionLabel,
  onAction,
  actionDisabled,
}: {
  message: ReactNode
  actionLabel: string
  onAction: () => void
  actionDisabled?: boolean
}) {
  return (
    <div className="pixel-save-error" role="alert">
      <span className="pixel-save-error-msg">{message}</span>
      <button
        type="button"
        className="pixel-save-error-btn"
        onClick={onAction}
        disabled={actionDisabled}
      >
        {actionLabel}
      </button>
    </div>
  )
}

/** Failure toast shown when a recording couldn't be sent — offers a resend. */
function SaveError() {
  const { saveError, saving, resend } = usePixelContext()
  if (!saveError) return null
  return (
    <ErrorToast
      message={saveError}
      actionLabel={saving ? 'Resending…' : 'Resend'}
      onAction={resend}
      actionDisabled={saving}
    />
  )
}

/** Always-on banner when the ingest server and/or coding agent are unreachable. */
function DisconnectBanner() {
  const { serverDown, agentUrl, agentDown } = usePixelContext()
  const [copied, setCopied] = useState(false)
  const copyDisconnect = useCopyDisconnect()
  const target: DisconnectTarget | null =
    serverDown && (agentDown || !agentUrl)
      ? 'both'
      : serverDown
        ? 'server'
        : agentUrl && agentDown
          ? 'agent'
          : null
  if (!target) return null
  return (
    <ErrorToast
      message={
        <span data-pixel-tour="disconnect-banner">
          {disconnectLabel(target)}. Copy a prompt for your coding agent to start Pixel.
        </span>
      }
      actionLabel={copied ? 'Copied' : 'Copy'}
      onAction={() => {
        void copyDisconnect(buildDisconnectCopy(target)).then((ok) => {
          if (ok) {
            setCopied(true)
            window.setTimeout(() => setCopied(false), 2000)
          }
        })
      }}
    />
  )
}

/**
 * The single overlay surface mounted by the host. Renders the floating control
 * bar, click radar blips, and drag rectangles. Only the control bar receives
 * pointer events; the rest passes through so the page stays interactive.
 */
export function Overlay({ className }: OverlayProps) {
  const {
    state,
    blips,
    removeBlip,
    dragRect,
    rectFlashes,
    removeRectFlash,
    drawStroke,
    drawStrokes,
    bar,
    tasks,
    serverDown,
    editing,
    commenting,
    timeTravel,
    agentOpen,
    agentUrl,
    agentDown,
    passthrough,
    designTokens,
  } = usePixelContext()

  // The overlay portals into `document.body`, which has no server-rendered
  // counterpart, so rendering it on the first client pass would diverge from the
  // server HTML and trip hydration. Waiting for an effect keeps the first client
  // render identical to the server's (nothing) and mounts the overlay after.
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => setHydrated(true), [])
  if (!hydrated) return null

  const active = state === 'recording' || state === 'paused'
  // Surface the bar (and its indicator) whenever there's status worth showing,
  // even while idle: active recordings on the server, or a connection error.
  const showBar =
    active ||
    bar.always ||
    serverDown ||
    (Boolean(agentUrl) && agentDown) ||
    tasks.length > 0 ||
    editing ||
    commenting ||
    timeTravel ||
    agentOpen

  return createPortal(
    <EditHistoryProvider>
      <SelectionProvider>
      <div className={className ? `pixel-overlay ${className}` : 'pixel-overlay'}>
        {showBar && <RecBar />}
        {/* One TokensProvider over BOTH the selection overlay (whose drag handles
            publish snap targets) and the design pane (whose pickers read them),
            so design-token snapping and the pickers share the same token set. */}
        <TokensProvider tokens={designTokens}>
          {editing && <Selection passthrough={passthrough} />}
          {editing && <ElementsPane />}
          {editing && <DesignPane />}
        </TokensProvider>
        {/* While editing a time-traveled version, hide the states pane entirely
            and show the normal edit UI (design pane); resume happens on exit. */}
        {timeTravel && !editing && <StatesPane />}
        {agentOpen && agentUrl && <AgentPane />}
        <DisconnectBanner />
        <SaveError />
        {rectFlashes.map((r) => (
          <RectFlashView key={r.id} flash={r} onDone={removeRectFlash} />
        ))}
        {dragRect && <DragRect rect={dragRect} />}
        {drawStrokes.map((s) => (
          <DrawStroke key={s.id} stroke={s} />
        ))}
        {drawStroke && <DrawStroke stroke={drawStroke} />}
        {blips.map((b) => (
          <Blip key={b.id} data={b} onDone={removeBlip} />
        ))}
        <Onboarding />
      </div>
      </SelectionProvider>
    </EditHistoryProvider>,
    document.body,
  )
}
