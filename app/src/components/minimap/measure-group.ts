import { childMatching, readEntryInfo, readStatus, type BandInfo } from './classify'
import { measureRect } from './math'
import type { MeasuredBand } from './types'

function isTool(node: HTMLElement): boolean {
  return node.dataset.mmKind === 'tool'
}

function bandInfo(node: HTMLElement): BandInfo | null {
  const info = readEntryInfo(node)
  return info?.role === null ? info : null
}

/** The tool and thinking rows of the group's body, in document order. */
function bodyItems(group: HTMLElement): HTMLElement[] {
  const body = childMatching(group, '[data-mm-part="group-body"]')
  if (!body) return []
  return Array.from(body.children).filter(
    (node): node is HTMLElement =>
      node instanceof HTMLElement &&
      (isTool(node) || node.dataset.mmKind === 'thinking'),
  )
}

/** The one band of a collapsed group with nothing pinned: its head. */
function headBand(
  group: HTMLElement,
  items: HTMLElement[],
  origin: number,
  key: string,
): MeasuredBand {
  const tools = items.filter(isTool)
  const thoughts = items.length - tools.length
  const firstTool = tools[0] ? bandInfo(tools[0]) : null
  const head = childMatching(group, '[data-block-head="tool-group"]')
  const callLabel =
    tools.length > 1
      ? `${tools.length} calls`
      : tools.length === 1
        ? firstTool?.label ?? 'tools'
        : ''
  const thoughtLabel =
    thoughts > 0 ? `${thoughts} thought${thoughts === 1 ? '' : 's'}` : ''
  return {
    key: `${key}-g`,
    tone: firstTool?.tone ?? 'other',
    status: readStatus(group),
    label: [callLabel, thoughtLabel].filter(Boolean).join(' · ') || 'tools',
    count: 1,
    ...measureRect(head ?? group, origin),
    container: null,
    report: null,
  }
}

/**
 * The bands of a tool group. The group is a wrapper, not an entry, and one body
 * is mounted in both states. Open, every tool and thinking row is a band in
 * document order. Collapsed, only the pinned failed or denied rows are visible;
 * with none pinned, one band for the head keeps the call run from vanishing.
 * Hidden rows are never measured.
 */
export function measureGroup(
  group: HTMLElement,
  origin: number,
  key: string,
): MeasuredBand[] {
  const items = bodyItems(group)
  const open = group.dataset.blockOpen !== 'false'
  const visible = open
    ? items
    : items.filter((node) => isTool(node) && node.dataset.pinned === 'true')
  if (!open && visible.length === 0) return [headBand(group, items, origin, key)]

  // A dotted container wraps only a bulk group's visible call bands, and only
  // when there are at least two. Thinking rows, a single pinned failure, the
  // head band and standalone tool rows keep the 3px inset.
  const container = visible.filter(isTool).length >= 2 ? `${key}-g` : null
  return visible.flatMap((item, index) => {
    const info = bandInfo(item)
    if (!info) return []
    return {
      key: `${key}-${open ? 'g' : 'p'}-${index}`,
      tone: info.tone,
      status: info.status,
      label: info.label,
      count: 1,
      ...measureRect(item, origin),
      container: isTool(item) ? container : null,
      report: null,
    }
  })
}
