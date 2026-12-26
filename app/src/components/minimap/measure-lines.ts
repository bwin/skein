import { HOOK } from './classify'
import { clamp } from './math'
import type { MeasuredLine } from './types'

interface LineRect {
  top: number
  bottom: number
  left: number
  right: number
}

/** The client rects of every visible text node, top to bottom. */
function textRects(text: HTMLElement): DOMRect[] {
  const walker = text.ownerDocument.createTreeWalker(text, NodeFilter.SHOW_TEXT)
  const rects: DOMRect[] = []
  let node = walker.nextNode()
  while (node) {
    if (
      node.textContent?.trim() &&
      !node.parentElement?.closest(`${HOOK.ellipsis}, [hidden]`)
    ) {
      const range = text.ownerDocument.createRange()
      range.selectNodeContents(node)
      for (const lineRect of Array.from(range.getClientRects())) {
        if (lineRect.width > 0.5 && lineRect.height > 0.5) rects.push(lineRect)
      }
    }
    node = walker.nextNode()
  }
  return rects.sort((a, b) => a.top - b.top || a.left - b.left)
}

/** Inline bold or code splits a visual line into several rects: join them. */
function mergeLines(rects: DOMRect[]): LineRect[] {
  const merged: LineRect[] = []
  for (const rect of rects) {
    const previous = merged[merged.length - 1]
    if (
      previous &&
      rect.top < previous.bottom - 0.5 &&
      rect.bottom > previous.top + 0.5
    ) {
      previous.left = Math.min(previous.left, rect.left)
      previous.right = Math.max(previous.right, rect.right)
      previous.bottom = Math.max(previous.bottom, rect.bottom)
      continue
    }
    merged.push({
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
    })
  }
  return merged
}

/**
 * One tick per rendered prose line. Text nodes are ranged individually so a
 * block wrapper never contributes its own bounding box.
 */
export function measureAssistantLines(
  entry: HTMLElement,
  origin: number,
  blockTop: number,
): MeasuredLine[] {
  const text = entry.querySelector<HTMLElement>(HOOK.text)
  if (!text) return []
  const textRect = text.getBoundingClientRect()
  if (textRect.width <= 0) return []

  return mergeLines(textRects(text)).map((line) => {
    const left = clamp(line.left - textRect.left, 0, textRect.width)
    const right = clamp(line.right - textRect.left, 0, textRect.width)
    return {
      top: line.top - origin - blockTop,
      leftFraction: clamp(left / textRect.width, 0, 1),
      widthFraction: clamp(Math.max(1, right - left) / textRect.width, 0.02, 1),
    }
  })
}
