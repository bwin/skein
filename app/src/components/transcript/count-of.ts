import { formatCount } from '../../format'

/** A count with its noun: `1 line`, `1,234 lines`. The plural only adds an `s`. */
export function countOf(count: number, noun: string): string {
  return `${formatCount(count)} ${noun}${count === 1 ? '' : 's'}`
}
