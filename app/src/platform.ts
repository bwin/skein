/**
 * Platform-aware labels for the shortcut surface.
 *
 * The bindings themselves are intentionally asymmetric:
 * - the command palette is a command-like action, so it uses Command on macOS
 *   and Control elsewhere;
 * - the numeric session picker stays on Control everywhere. Command+1..8 are
 *   browser tab shortcuts on macOS, and the picker must work in browser mode;
 * - the crew picker uses Alt on every platform, shown as Option (⌥) on macOS.
 *   It is a hold of its own and never requires Control.
 */
export const IS_MAC =
  typeof navigator !== 'undefined' &&
  (/Mac|iPhone|iPad|iPod/i.test(navigator.platform) ||
    /Mac/i.test(
      (navigator as Navigator & { userAgentData?: { platform?: string } })
        .userAgentData?.platform ?? '',
    ))

/** Command on macOS, Control elsewhere. */
export const MOD_LABEL = IS_MAC ? '⌘' : 'Ctrl'
/** Visible command-palette accelerator, e.g. ⌘K / Ctrl+K. */
export const PALETTE_LABEL = IS_MAC ? '⌘K' : 'Ctrl+K'
/** The hold-to-pick modifier: Control on every platform. */
export const PICKER_LABEL = IS_MAC ? '⌃' : 'Ctrl'
/** The crew picker: Alt everywhere, Option (⌥) on macOS. */
export const CREW_PICKER_LABEL = IS_MAC ? '⌥' : 'Alt'

/** True when the platform-command modifier is down. */
export function isModPressed(event: {
  metaKey: boolean
  ctrlKey: boolean
}): boolean {
  return IS_MAC ? event.metaKey : event.ctrlKey
}
