// Pixel-exact comparison of two captures (pixelmatch, threshold 0).
import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'

function listShots(dir) {
  const shots = new Set()
  for (const w of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!w.isDirectory() || !/^\d+$/.test(w.name)) continue
    for (const f of fs.readdirSync(path.join(dir, w.name))) {
      if (f.endsWith('.png')) shots.add(`${w.name}/${f}`)
    }
  }
  return shots
}

/** Differing pixel count of two PNG buffers (threshold 0); null on a size mismatch. */
export function countDiff(bufA, bufB) {
  if (bufA.equals(bufB)) return 0
  const a = PNG.sync.read(bufA)
  const b = PNG.sync.read(bufB)
  if (a.width !== b.width || a.height !== b.height) return null
  return pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0, includeAA: true })
}

function compare(fileA, fileB, diffFile) {
  const a = PNG.sync.read(fs.readFileSync(fileA))
  const b = PNG.sync.read(fs.readFileSync(fileB))
  if (a.width !== b.width || a.height !== b.height) {
    return `size ${a.width}x${a.height} vs ${b.width}x${b.height}`
  }
  const out = new PNG({ width: a.width, height: a.height })
  const count = pixelmatch(a.data, b.data, out.data, a.width, a.height, {
    threshold: 0,
    includeAA: true,
  })
  if (!count) return null
  fs.mkdirSync(path.dirname(diffFile), { recursive: true })
  fs.writeFileSync(diffFile, PNG.sync.write(out))
  return `${count} px`
}

/** Prints the report; returns true when the captures are identical. */
export function diffCaptures(root, nameA, nameB) {
  const dirA = path.join(root, nameA)
  const dirB = path.join(root, nameB)
  for (const dir of [dirA, dirB]) {
    if (!fs.existsSync(dir)) throw new Error(`no capture at ${dir}`)
  }
  const diffDir = path.join(root, `diff-${nameA}-${nameB}`)
  fs.rmSync(diffDir, { recursive: true, force: true })
  const a = listShots(dirA)
  const b = listShots(dirB)
  const onlyA = [...a].filter((s) => !b.has(s)).sort()
  const onlyB = [...b].filter((s) => !a.has(s)).sort()
  const differing = []
  let identical = 0
  for (const shot of [...a].filter((s) => b.has(s)).sort()) {
    const result = compare(path.join(dirA, shot), path.join(dirB, shot), path.join(diffDir, shot))
    if (result) differing.push(`${shot}: ${result}`)
    else identical += 1
  }
  const section = (title, items) => {
    console.log(`${title}: ${items.length}`)
    for (const item of items) console.log(`  ${item}`)
  }
  section(`only in ${nameA}`, onlyA)
  section(`only in ${nameB}`, onlyB)
  section('differing', differing)
  console.log(`identical: ${identical}`)
  if (differing.length) console.log(`diff images: ${diffDir}`)
  return !onlyA.length && !onlyB.length && !differing.length
}
