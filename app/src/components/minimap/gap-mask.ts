import { clamp, round2 } from './math'

/**
 * The gap is the real track, never a painted stripe. Each half-turn gets one
 * 1px mask hole per edge band at band-left + 2px (after the 2px status edge).
 * White is opaque, black is the hole; `mask-mode: luminance` supplies the
 * semantics for a data-URI image.
 */
export function gapMaskUrl(
  width: number,
  height: number,
  holes: Array<{ x: number; top: number; height: number }>,
): string {
  const w = Math.max(1, round2(width))
  const h = Math.max(1, round2(height))
  let holeRects = ''
  for (const hole of holes) {
    const x = clamp(round2(hole.x), 0, Math.max(0, w - 1))
    const y = clamp(round2(hole.top), 0, Math.max(0, h - 0.5))
    const holeHeight = Math.max(0.5, Math.min(round2(hole.height), h - y))
    holeRects += `<rect x="${x}" y="${y}" width="1" height="${holeHeight}" fill="#000"/>`
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" ` +
    `viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" shape-rendering="crispEdges">` +
    `<defs><mask id="g" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}">` +
    `<rect width="${w}" height="${h}" fill="#fff"/>${holeRects}</mask></defs>` +
    `<rect width="${w}" height="${h}" fill="#fff" mask="url(#g)"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
