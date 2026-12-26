// Raw V8 coverage of a module that was run as generated code (Vite's output),
// mapped back to the source file through its source map. Used for src/ in the
// unit tests (Vite's SSR loader) and in the browser (Vite's dev server).
//
// A module is often run many times (once per loadTs call, test process or page).
// Each run is an instance: "run" is decided per instance, then the instances are
// OR-ed per source line and per function. Ranges are never compared across
// instances by offset, because V8 only writes a range where its count differs
// from its parent's, so two instances have different sets of ranges.
import { TraceMap, decodedMappings, originalPositionFor } from '@jridgewell/trace-mapping'

/** Generated code and its map, prepared once and shared by every instance. */
export function prepareModule(code, map) {
  const lineStarts = [0]
  for (let i = code.indexOf('\n'); i !== -1; i = code.indexOf('\n', i + 1)) lineStarts.push(i + 1)
  const traced = new TraceMap(map)
  const segments = decodedMappings(traced)
  const lines = lineStarts.map((start, index) => {
    const end = index + 1 < lineStarts.length ? lineStarts[index + 1] - 1 : code.length
    const text = code.slice(start, end)
    const first = text.search(/\S/)
    const source = segments[index]?.find((segment) => segment.length >= 4)
    if (first === -1 || !source) return null
    return { from: start + first, to: start + text.trimEnd().length, sourceLine: source[2] + 1 }
  })
  return { code, lineStarts, traced, lines }
}

function lineOf(lineStarts, offset) {
  let low = 0
  let high = lineStarts.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (lineStarts[middle] <= offset) low = middle
    else high = middle - 1
  }
  return low
}

/**
 * Every range of every function, shifted by `prefix` and nested: `parent` is the
 * index of the smallest range around it, `paint[offset]` the innermost range there.
 */
function nestRanges(functions, prefix, length) {
  const ranges = functions
    .flatMap((fn) => fn.ranges)
    .map((range) => ({ from: range.startOffset - prefix, to: range.endOffset - prefix, count: range.count }))
    .filter((range) => range.to > 0 && range.from < length)
    .sort((a, b) => a.from - b.from || b.to - a.to)
  const paint = new Int32Array(length).fill(-1)
  const stack = []
  ranges.forEach((range, index) => {
    while (stack.length > 0 && ranges[stack.at(-1)].to < range.to) stack.pop()
    range.parent = stack.length > 0 ? stack.at(-1) : -1
    stack.push(index)
    paint.fill(index, Math.max(0, range.from), Math.min(length, range.to))
  })
  return { ranges, paint }
}

/**
 * Source lines that ran in one instance: a generated line ran when the innermost
 * range that holds the whole trimmed line has a count above zero.
 * @returns {Map<number, boolean>} source line → ran
 */
function instanceLines(module, nested) {
  const result = new Map()
  for (const line of module.lines) {
    if (!line) continue
    let index = nested.paint[line.from]
    while (index !== -1 && nested.ranges[index].to < line.to) index = nested.ranges[index].parent
    const ran = index !== -1 && nested.ranges[index].count > 0
    result.set(line.sourceLine, (result.get(line.sourceLine) ?? false) || ran)
  }
  return result
}

const EXPORT_GETTER = /^Object\.defineProperty\(__vite_ssr_exports__,/
/** Functions V8 makes up, such as `<instance_members_initializer>` for class fields. */
const SYNTHETIC = /^<.*>$/

/**
 * Functions of one instance, keyed by their source position. Functions that map
 * to no source position (generated code), the getters Vite generates for the
 * export object and V8's synthetic functions are left out, and so is the
 * function of the whole module.
 */
function instanceFunctions(module, functions, prefix) {
  const result = new Map()
  for (const fn of functions) {
    const first = fn.ranges[0]
    const from = first.startOffset - prefix
    if (from < 0 || (from === 0 && first.endOffset - prefix >= module.code.length)) continue
    if (SYNTHETIC.test(fn.functionName)) continue
    const line = lineOf(module.lineStarts, from)
    if (fn.functionName === 'get' && EXPORT_GETTER.test(module.code.slice(module.lineStarts[line]))) continue
    const column = from - module.lineStarts[line]
    const source = originalPositionFor(module.traced, { line: line + 1, column })
    if (source.line == null) continue
    result.set(`${source.line}:${source.column}`, {
      name: fn.functionName || '(anon)',
      line: source.line,
      called: first.count > 0,
    })
  }
  return result
}

/** Per source file: lines and functions OR-ed over every instance added. */
export class FileCoverage {
  lines = new Map()
  functions = new Map()

  add(module, functions, prefix) {
    const nested = nestRanges(functions, prefix, module.code.length)
    for (const [line, ran] of instanceLines(module, nested)) {
      this.lines.set(line, (this.lines.get(line) ?? false) || ran)
    }
    for (const [key, fn] of instanceFunctions(module, functions, prefix)) {
      const known = this.functions.get(key)
      if (known) known.called ||= fn.called
      else this.functions.set(key, { ...fn })
    }
  }

  /** The row shape the report uses. */
  row(file) {
    const fns = [...this.functions.values()].sort((a, b) => a.line - b.line)
    const ranLines = [...this.lines.values()].filter(Boolean).length
    return {
      file,
      lines: [ranLines, this.lines.size],
      functions: [fns.filter((fn) => fn.called).length, fns.length],
      uncalled: fns.filter((fn) => !fn.called).map(({ name, line }) => ({ name, line })),
    }
  }
}

/** Rows for every file, sorted by path. */
export function rowsOf(byFile) {
  return [...byFile.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([file, coverage]) => coverage.row(file))
}
