// How a task is shown in a transcript: the minimap status of its card and whether it is a card or a rollup row.
import type { TaskStatus } from '../../model'

/** The value of `data-mm-status` on a task card or rollup; the minimap reads it. */
export function taskMapStatus(status: TaskStatus): string {
  return status === 'async-launched' ? 'async' : status
}

/**
 * Whether a task is shown as a card in the viewed pane. `baseDepth` is the depth
 * of the agent that the pane shows (0 for the main session): its own subagents
 * are cards, theirs are rollup rows.
 */
export function isDirectChild(spawnDepth: number, baseDepth: number): boolean {
  return spawnDepth - baseDepth < 2
}
