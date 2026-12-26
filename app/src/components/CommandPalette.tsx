import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { useSessionsStore } from '../sessions'
import type { SessionMeta } from '../sessions'
import {
  copyText,
  isPaletteToggle,
  isRunningStatus,
  paletteCommands,
  parsePaletteInput,
  rankResults,
} from '../commands/palette'
import type { CommandId, PaletteMode, PaletteResult } from '../commands/palette'
import { formatCost, formatRelative } from '../format'
import { useHotkeys } from '../hotkeys'
import { PALETTE_LABEL } from '../platform'
import { sessionWord } from '../status'
import type { SessionWord } from '../status'
import { Tooltip } from './Tooltip'
import { Modal } from './ui/Modal'
import { StatusDot } from './ui/StatusDot'

/**
 * The command palette. Ctrl/Cmd+K opens it and closes it again; a modal above
 * it blocks the key (decision 41).
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  useHotkeys('palette', {
    onKeyDown: (event) => {
      if (!isPaletteToggle(event)) return false
      setOpen((current) => !current)
      return true
    },
  })
  return open ? <PaletteDialog onClose={() => setOpen(false)} /> : null
}

/** What choosing a row does. Sets a notice instead of closing when it cannot. */
function usePaletteRunner(
  session: SessionMeta | null,
  running: boolean,
  onClose: () => void,
  setNotice: (notice: string) => void,
) {
  const selectSession = useSessionsStore((state) => state.selectSession)
  const clearSelection = useSessionsStore((state) => state.clearSelection)
  const stop = useSessionsStore((state) => state.stop)
  const openDraft = useSessionsStore((state) => state.openDraft)

  const runCommand = async (id: CommandId) => {
    if (id === 'new') {
      onClose()
      openDraft()
      return
    }

    if (id === 'mock') {
      onClose()
      window.location.assign('?mock=1')
      return
    }

    if (!session) {
      setNotice('no session selected')
      return
    }

    if (id === 'copy') {
      const copied = await copyText(session.id)
      if (copied) onClose()
      else setNotice(`clipboard blocked — ${session.id}`)
      return
    }

    if (id === 'close') {
      if (running) {
        const ok = await stop(session.id)
        if (!ok) {
          setNotice(useSessionsStore.getState().error ?? 'stop failed')
          return
        }
      }
      clearSelection()
      onClose()
      return
    }

    if (id === 'stop') {
      if (!running) {
        setNotice('not attached — nothing to stop')
        return
      }
      const ok = await stop(session.id)
      if (ok) onClose()
      else setNotice(useSessionsStore.getState().error ?? 'stop failed')
    }
  }

  const choose = (result: PaletteResult) => {
    if (result.kind === 'session') {
      onClose()
      void selectSession(result.session.id)
      return
    }
    void runCommand(result.command.id)
  }

  return choose
}

type SessionStates = ReturnType<typeof useSessionsStore.getState>['states']

/** A session result's status word, as the session list prints it; null for a command. */
function paletteWord(result: PaletteResult, states: SessionStates): SessionWord | null {
  if (result.kind !== 'session') return null
  const state = states[result.key]
  return sessionWord(state?.status ?? result.status, state)
}

function PaletteDialog({ onClose }: { onClose: () => void }) {
  const sessions = useSessionsStore((state) => state.sessions)
  const states = useSessionsStore((state) => state.states)
  const selectedId = useSessionsStore((state) => state.selectedId)

  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const parsed = useMemo(() => parsePaletteInput(query), [query])

  const session = selectedId
    ? sessions.find((item) => item.id === selectedId) ?? null
    : null
  const currentStatus = session
    ? states[session.id]?.status ?? session.status
    : null
  const running = currentStatus ? isRunningStatus(currentStatus) : false

  const commands = useMemo(
    () => paletteCommands(session !== null, running),
    [running, session],
  )
  const results = useMemo(
    () => rankResults(parsed, commands, sessions, states),
    [commands, parsed, sessions, states],
  )
  const activeIndex = results.length
    ? Math.min(active, results.length - 1)
    : 0

  // Keep the active row visible while arrowing through a long list.
  useEffect(() => {
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-palette-index="${activeIndex}"]`,
    )
    row?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const choose = usePaletteRunner(session, running, onClose, setNotice)

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!results.length) return
      setActive((value) => (Math.min(value, results.length - 1) + 1) % results.length)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!results.length) return
      setActive(
        (value) =>
          (Math.min(value, results.length - 1) - 1 + results.length) % results.length,
      )
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const result = results[activeIndex]
      if (result) choose(result)
    }
  }

  const activeDescendant = results.length
    ? `palette-option-${activeIndex}`
    : undefined

  return (
    <Modal
      layer="palette"
      label="Command palette"
      onDismiss={onClose}
      initialFocusRef={inputRef}
      scrimClassName="palette-backdrop"
      className="palette"
    >
      <div className="palette-input-row">
        <span className="palette-caret" aria-hidden="true">
          ›
        </span>
        <input
          ref={inputRef}
          className="palette-input"
          type="text"
          value={query}
          spellCheck={false}
          autoComplete="off"
          placeholder="type a command, or @ to search sessions"
          aria-label="Search commands and sessions"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls="palette-listbox"
          aria-activedescendant={activeDescendant}
          onChange={(event) => {
            setQuery(event.currentTarget.value)
            setActive(0)
            setNotice(null)
          }}
          onKeyDown={onInputKeyDown}
        />
        <span className="palette-mode">
          {parsed.mode === 'sessions' ? 'sessions' : 'commands'}
        </span>
        <span className="palette-key" aria-hidden="true">
          esc
        </span>
      </div>

      <div
        ref={listRef}
        id="palette-listbox"
        className="palette-list"
        role="listbox"
        aria-label={parsed.mode === 'sessions' ? 'Sessions' : 'Commands'}
      >
        {results.length === 0 ? (
          <div className="palette-empty">
            {parsed.mode === 'sessions'
              ? `no sessions match “${parsed.query}”`
              : `no commands match “${parsed.query}”`}
          </div>
        ) : (
          results.map((result, index) => (
            <PaletteRow
              key={`${result.kind}-${result.key}`}
              result={result}
              word={paletteWord(result, states)}
              index={index}
              selected={index === activeIndex}
              onHover={() => setActive(index)}
              onChoose={() => choose(result)}
            />
          ))
        )}
      </div>

      <PaletteFoot
        status={notice ?? idleStatus(parsed.mode, results.length)}
        enterWord={parsed.mode === 'sessions' ? 'open' : 'run'}
      />
    </Modal>
  )
}

interface PaletteRowProps {
  result: PaletteResult
  /** The session's status word, as the session list prints it; null for a command. */
  word: SessionWord | null
  index: number
  selected: boolean
  onHover: () => void
  onChoose: () => void
}

function PaletteRow({ result, word, index, selected, onHover, onChoose }: PaletteRowProps) {
  const row = {
    id: `palette-option-${index}`,
    'data-palette-index': index,
    role: 'option',
    'aria-selected': selected,
    onMouseDown: (event: MouseEvent) => event.preventDefault(),
    onMouseEnter: onHover,
    onClick: onChoose,
  }
  if (result.kind === 'command') {
    return (
      <div {...row} className={`palette-row${selected ? ' is-active' : ''}`}>
        <span className="palette-row-main">
          <span className="palette-label">{result.command.label}</span>
        </span>
        <span className="palette-hint">{result.command.hint}</span>
      </div>
    )
  }

  const { session: item } = result
  const wordText = word ?? sessionWord(result.status)
  return (
    <div
      {...row}
      aria-label={`${item.title} — ${item.project || 'project'} — ${wordText}`}
      className={`palette-row is-session${selected ? ' is-active' : ''}`}
    >
      <Tooltip content={wordText}>
        <span className="session-row-dot">
          <StatusDot word={wordText} />
        </span>
      </Tooltip>
      <span className="palette-session-main">
        <span className="palette-session-title">{item.title}</span>
        <span className="palette-session-meta">
          <span className="palette-project">{item.project || 'project'}</span>
          <span className="palette-sep" aria-hidden="true">
            ·
          </span>
          <span>{formatCost(item.costUsd)}</span>
          <span className="palette-sep" aria-hidden="true">
            ·
          </span>
          <span>{formatRelative(item.updatedAt)}</span>
        </span>
      </span>
      <span className="palette-session-id" aria-hidden="true">
        {item.id.slice(0, 8)}
      </span>
    </div>
  )
}

/** What the foot says when there is no notice. */
function idleStatus(mode: PaletteMode, count: number): string {
  return mode === 'commands'
    ? 'type @ to search sessions'
    : `${count} session${count === 1 ? '' : 's'}`
}

function PaletteFoot({ status, enterWord }: { status: string; enterWord: string }) {
  return (
    <div className="palette-foot">
      <span className="palette-notice" role="status" aria-live="polite">
        {status}
      </span>
      <span className="palette-foot-spacer" />
      <span className="palette-foot-keys">
        <span>↑↓</span> move
        <span>↵</span> {enterWord}
        <span>esc</span> close
        <span>{PALETTE_LABEL}</span> toggle
      </span>
    </div>
  )
}
