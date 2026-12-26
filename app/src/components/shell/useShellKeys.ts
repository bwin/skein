import { useHotkeys } from '../../hotkeys'
import { isModPressed } from '../../platform'
import { isInOverlay } from '../../ui/overlay-registry'
import { focusComposerPrompt } from './focus-composer'

interface ShellKeyActions {
  onToggleRail: () => void
  onOpenSettings: () => void
  /** Ends the session picker: its modifier is part of the chords here. */
  onCancelHold: () => void
}

/** Editable fields keep their own `/` key; the shortcut must never steal it. */
function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      'input, textarea, select, [contenteditable], [role="textbox"]',
    ) !== null
  )
}

/**
 * Match a command chord by physical key or typed character. macOS substitutes a
 * character for Option+B (event.key becomes '∫'), while non-QWERTY layouts can
 * put the letter on a different event.code, so both have to count.
 */
function isChordKey(event: KeyboardEvent, letter: string): boolean {
  return (
    event.code === `Key${letter.toUpperCase()}` ||
    event.key.toLowerCase() === letter
  )
}

/** The shell's shortcuts. Cmd takes the place of Ctrl on macOS. */
export function useShellKeys({
  onToggleRail,
  onOpenSettings,
  onCancelHold,
}: ShellKeyActions): void {
  // Reload (Ctrl+R), the session list (Ctrl+B), the crew pane (Ctrl+Alt+B).
  useHotkeys('view', {
    onKeyDown: (event) => {
      if (!isModPressed(event) || event.shiftKey) return false
      // AltGr reports Ctrl+Alt on Windows; leave those characters alone.
      if (event.getModifierState('AltGraph')) return false

      if (isChordKey(event, 'r') && !event.altKey) {
        // The browser reloads on it too. Taking the key makes Electron and the
        // browser reload exactly once, through the same path.
        if (!event.repeat) {
          onCancelHold()
          window.location.reload()
        }
        return true
      }
      if (isChordKey(event, 'b')) {
        if (event.repeat) return true
        onCancelHold()
        // The session view owns the crew pane; without one nobody listens.
        if (event.altKey) window.dispatchEvent(new Event('skein:toggle-crew'))
        else onToggleRail()
        return true
      }
      return false
    },
  })

  useHotkeys('global', {
    onKeyDown: (event) => {
      if (event.defaultPrevented) return false
      if (event.key === ',' && isModPressed(event)) {
        if (event.altKey || event.shiftKey) return false
        onOpenSettings()
        return true
      }
      // A bare `/` focuses the prompt and never types the slash.
      if (event.key !== '/') return false
      if (event.ctrlKey || event.metaKey || event.altKey) return false
      if (event.isComposing || event.keyCode === 229) return false
      if (isEditableTarget(event.target) || isInOverlay(event.target)) return false
      return focusComposerPrompt()
    },
  })
}
