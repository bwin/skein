// When a finished block may skip a render. `buildModel` makes new entry objects
// for every event, so identity says nothing: the blocks compare what is in them.
import type { ReplayModel, ToolEntry } from '../../model'
import type { GroupStep } from './entry-groups'

function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  return Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype
}

/**
 * Whether two values hold the same plain data. Parts that an event did not touch
 * are usually the same objects, so a long transcript is compared quickly.
 * Anything that is not plain data counts as different unless it is identical.
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!isPlain(a) || !isPlain(b)) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((key) => Object.hasOwn(b, key) && sameData(a[key], b[key]))
}

interface WithModel {
  model: ReplayModel
}

/** Tool blocks read only the denials of their own calls from the model. */
function sameDenials(a: WithModel, b: WithModel, tools: GroupStep[]): boolean {
  return tools.every(
    (step) =>
      step.kind === 'thinking' ||
      sameData(
        a.model.denials[step.toolUseId],
        b.model.denials[step.toolUseId],
      ),
  )
}

function sameWithoutModel<T extends WithModel>(a: T, b: T): boolean {
  return sameData({ ...a, model: null }, { ...b, model: null })
}

export function sameToolRow<T extends WithModel & { entry: ToolEntry }>(
  a: T,
  b: T,
): boolean {
  return sameWithoutModel(a, b) && sameDenials(a, b, [b.entry])
}

export function sameToolGroup<T extends WithModel & { entries: GroupStep[] }>(
  a: T,
  b: T,
): boolean {
  return sameWithoutModel(a, b) && sameDenials(a, b, b.entries)
}
