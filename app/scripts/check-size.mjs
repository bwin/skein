// Size ratchet (decision 38): a file stays under 400 lines, a function under
// 150. Offenders are listed in baselines/size.json; a listed file or function
// may not grow, anything not listed must comply. `--update` rewrites the list
// (it refuses while anything grew or a new offender appeared).
//
// Covering a new folder: add it to ROOTS, then run once with `--seed <folder>`.
// That records the folder under `roots` with its present offenders and touches no
// other entry. It refuses for a folder the baseline already has.
//
// Measurement:
//  - file length = number of lines in the file (a trailing newline does not
//    add a line). Code and stylesheets (.ts .tsx .mts .mjs .cjs .js .css).
//  - function length = lines from the first line of the function node to its
//    last, inclusive, taken from the TypeScript parser: function declarations
//    and expressions, arrow functions, methods, constructors and accessors.
//    Parameters and the signature count; a leading comment does not. A nested
//    function is measured on its own and also counts inside its parent, so a
//    React component is measured with the hooks and callbacks written in it.
//  - function identity = `file::name#n`: `name` is the declared name, the
//    variable or property it is assigned to, `test("title")` for a callback of a
//    call whose first argument is a string, or `<anonymous in parent>`; `n` numbers
//    repeats of the same name in the file, in source order.
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import ts from 'typescript'
import { APP_DIR, SEED, UPDATE, done, readBaseline, seedRefusal, writeBaseline } from './lib-baseline.mjs'

const FILE_LIMIT = 400
const FUNCTION_LIMIT = 150
const ROOTS = ['src', 'server', 'electron', 'shared', 'scripts', 'tests']
const CODE = /\.(?:ts|tsx|mts|mjs|cjs|js)$/
const SIZED = /\.(?:ts|tsx|mts|mjs|cjs|js|css)$/
const SKIP_DIRS = new Set(['node_modules', 'dist', '.reports', '.visual-baseline'])

async function* walk(dir) {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else if (SIZED.test(entry.name)) yield full
  }
}

function scriptKind(file) {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX
  if (file.endsWith('.ts') || file.endsWith('.mts')) return ts.ScriptKind.TS
  return ts.ScriptKind.JS
}

function nameOf(node, parentName) {
  if (node.name && ts.isIdentifier(node.name)) return node.name.text
  if (node.name && (ts.isStringLiteral(node.name) || ts.isPrivateIdentifier(node.name))) {
    return node.name.text
  }
  if (ts.isConstructorDeclaration(node)) return 'constructor'
  const p = node.parent
  if (p && ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text
  if (p && ts.isPropertyAssignment(p) && p.name && 'text' in p.name) return p.name.text
  if (p && ts.isPropertyDeclaration(p) && p.name && 'text' in p.name) return p.name.text
  if (p && ts.isBinaryExpression(p) && ts.isPropertyAccessExpression(p.left)) {
    return p.left.name.text
  }
  if (p && ts.isCallExpression(p) && p.arguments[0] && ts.isStringLiteralLike(p.arguments[0])) {
    const callee = ts.isPropertyAccessExpression(p.expression) ? p.expression.name : p.expression
    if (ts.isIdentifier(callee)) return `${callee.text}("${p.arguments[0].text}")`
  }
  return `<anonymous in ${parentName}>`
}

function functionLengths(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file))
  const found = []
  const visit = (node, parentName) => {
    let next = parentName
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isConstructorDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node)
    ) {
      const name = nameOf(node, parentName)
      const start = source.getLineAndCharacterOfPosition(node.getStart(source)).line
      const end = source.getLineAndCharacterOfPosition(node.end).line
      found.push({ name, start, length: end - start + 1 })
      next = name
    }
    ts.forEachChild(node, (child) => visit(child, next))
  }
  visit(source, '<module>')
  return found
}

const files = {}
const functions = {}
for (const root of ROOTS) {
  for await (const full of walk(path.join(APP_DIR, root))) {
    const rel = path.relative(APP_DIR, full).split(path.sep).join('/')
    const text = (await readFile(full, 'utf8')).replace(/\r\n/g, '\n')
    const lines = text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length
    if (lines > FILE_LIMIT) files[rel] = lines
    if (CODE.test(full)) {
      const seen = new Map()
      for (const fn of functionLengths(rel, text).sort((a, b) => a.start - b.start)) {
        const n = (seen.get(fn.name) ?? 0) + 1
        seen.set(fn.name, n)
        if (fn.length > FUNCTION_LIMIT) functions[`${rel}::${fn.name}#${n}`] = fn.length
      }
    }
  }
}

const rootOf = (key) => key.split('/')[0]
const sorted = (m) => Object.fromEntries(Object.entries(m).sort(([a], [b]) => a.localeCompare(b)))
const write = async (roots, allFiles, allFunctions) => {
  await writeBaseline('size.json', {
    limits: { fileLines: FILE_LIMIT, functionLines: FUNCTION_LIMIT },
    roots,
    files: sorted(allFiles),
    functions: sorted(allFunctions),
  })
  console.log('  baseline written: scripts/baselines/size.json')
}

let baseline = await readBaseline('size.json')
const failures = []
if (SEED !== null) {
  const entries = Object.keys({ ...baseline?.files, ...baseline?.functions })
  const refusal = seedRefusal(ROOTS, [...(baseline?.roots ?? []), ...entries.map(rootOf)])
  if (refusal) failures.push(refusal)
  else {
    const seeded = (m) => Object.fromEntries(Object.entries(m).filter(([key]) => rootOf(key) === SEED))
    await write(
      [...(baseline?.roots ?? []), SEED],
      { ...baseline?.files, ...seeded(files) },
      { ...baseline?.functions, ...seeded(functions) },
    )
    baseline = await readBaseline('size.json')
  }
}
if (!baseline) failures.push('missing scripts/baselines/size.json: run with --update')
const uncovered = ROOTS.filter((root) => baseline && !baseline.roots?.includes(root))
for (const root of uncovered) failures.push(`${root}/ has no baseline yet: run once with --seed ${root}`)
for (const [kind, current, allowed] of [
  ['file', files, baseline?.files],
  ['function', functions, baseline?.functions],
]) {
  for (const [key, value] of Object.entries(current)) {
    if (uncovered.includes(rootOf(key))) continue
    const was = allowed?.[key]
    if (was === undefined) {
      failures.push(`new ${kind} over the limit: ${key} (${value})`)
    } else if (value > was) {
      failures.push(`${kind} grew: ${key} ${was} -> ${value}`)
    }
  }
}

const sum = (m) => Object.keys(m).length
console.log(
  `size: ${sum(files)} files over ${FILE_LIMIT} lines, ` +
    `${sum(functions)} functions over ${FUNCTION_LIMIT} lines`,
)
if (UPDATE && (!baseline || failures.length === 0)) {
  await write(ROOTS, files, functions)
  done('size ratchet', [])
} else {
  done('size ratchet', failures)
}
