// redactLaunch with quotes in the command string (answer 132a) and in an args
// entry (answer 141a): a quoted word or entry is judged like the same one
// without its quotes, so quotes never show more.
// The rest of the redaction is tested through the sheet in
// mcp-redaction.test.mjs. Pure functions; nothing is read or run.
import test from 'node:test'
import assert from 'node:assert/strict'
import { redactLaunch } from './mcp-redact.mjs'

/**
 * Each row is `[command, args, shown command, shown args, masked]`; the
 * first two go in, the rest is what the sheet gets.
 * @param {[string, string[], string, string[], boolean][]} table
 */
function expectRows(table) {
  const actual = table.map(([command, args]) => {
    const { command: shown, args: shownArgs, masked } = redactLaunch(command, args, '')
    return [shown, shownArgs, masked]
  })
  assert.deepEqual(actual, table.map(([, , ...expected]) => expected))
}

test('a word quoted in part hides its value: --token="…", API_KEY=\'…\' and a flag --tok"en" before its value', () => {
  expectRows([
    ['server --token="zq5"', [], 'server --token=***', [], true],
    ["server API_KEY='zq7'", [], 'server API_KEY=***', [], true],
    ['server --tok"en" zq6', [], 'server --tok"en" ***', [], true],
  ])
})

test('a quoted word with blanks is judged part by part and shown without quotes when it hides something; one that hides nothing is shown as written', () => {
  expectRows([
    ['server "Authorization: Bearer zq8"', [], 'server Authorization: Bearer ***', [], true],
    ['server "my  project" --port 8080', [], 'server "my  project" --port 8080', [], false],
  ])
})

test('a quoted word with blanks after a quoted hiding flag or a hidden auth word is one argument and is hidden whole; a standalone Bearer hides only the next part; unquoted words stay separate', () => {
  expectRows([
    ['server "--token" "zq a b"', [], 'server "--token" ***', [], true],
    ['server --authorization "Bearer" "zq1 zq2"', [], 'server --authorization *** ***', [], true],
    ['server "Bearer" "zq1 zq2"', [], 'server "Bearer" *** zq2', [], true],
    ['server Bearer "zq1 zq2"', [], 'server Bearer *** zq2', [], true],
    ['server --token zq a b', [], 'server --token *** a b', [], true],
  ])
})

test('an unclosed quote runs to the end of the command and the value in it is hidden', () => {
  expectRows([['server "--token zq9', [], 'server --token ***', [], true]])
})

test('a quoted value with blanks that is hidden whole today stays hidden whole', () => {
  expectRows([
    ['server --token "zq10 zq11 zq12"', [], 'server --token ***', [], true],
    ['server API_KEY="zq13 zq14"', [], 'server API_KEY=***', [], true],
    ['server --authorization Bearer "zq19 zq20"', [], 'server --authorization *** ***', [], true],
    ['server --with-credentials --token "zq21 zq22"', [], 'server --with-credentials *** ***', [], true],
    ['server --header "X-Key: zq15 zq16"', [], 'server --header ***', [], true],
  ])
})

test('a quoted hiding flag that ends the command hides the first argument', () => {
  expectRows([['server "--token"', ['zq23', '--port', '8080'], 'server "--token"', ['***', '--port', '8080'], true]])
})

test('a quoted hiding flag with nothing after it to hide is shown as written and counts as masked, like the same flag without quotes', () => {
  expectRows([
    ['node', ["'--api-key'"], 'node', ["'--api-key'"], true],
    ['node', ['--api-key'], 'node', ['--api-key'], true],
    ['node "--token"', [], 'node "--token"', [], true],
    ['node --token', [], 'node --token', [], true],
    ['node "--token"', ['***'], 'node "--token"', ['***'], true],
    ['node --token', ['***'], 'node --token', ['***'], true],
  ])
})

test('a quoted program word keeps its first part as written and is shown as written unless a part after it is hidden; a quoted path after a plain flag is shown as written', () => {
  expectRows([
    ['"C:\\Program Files\\nodejs\\node.exe" server.js', [], '"C:\\Program Files\\nodejs\\node.exe" server.js', [], false],
    ['"C:/My Files/abcdefghijklmnopqrstuvwxyz0123456789" --port 1', [], '"C:/My Files/abcdefghijklmnopqrstuvwxyz0123456789" --port 1', [], false],
    ['"https://u:zq42@h.test/x" --port 1', [], '"https://***@h.test/x" --port 1', [], true],
    ['"run --token zq27" --port 8080', [], 'run --token *** --port 8080', [], true],
    ['"server --token" zq26', [], '"server --token" ***', [], true],
    ['node --config "C:\\My Files\\cfg.json"', [], 'node --config "C:\\My Files\\cfg.json"', [], false],
  ])
})

test('a quoted path with blanks is shown as written (answer 130a); after a hiding flag it is hidden, a flag inside it hides its value, and a part without a separator or a word that does not start like a path is judged by its shape', () => {
  const tail = 'abcdefghijklmnopqrstuvwxyz0123456789'
  expectRows([
    ['node --config "C:/My Files/some/long/path/without/dots/v2"', [], 'node --config "C:/My Files/some/long/path/without/dots/v2"', [], false],
    ['node "/Users/me/Library/Application Support/mcp-servers/weather-server-v2/build/index"', [], 'node "/Users/me/Library/Application Support/mcp-servers/weather-server-v2/build/index"', [], false],
    [`server "/home/my dir/${tail}"`, [], `server "/home/my dir/${tail}"`, [], false],
    [`server --token "/home/my dir/${tail}"`, [], 'server --token ***', [], true],
    ['sh -c "/usr/local/bin/my-server-v2-production-0123456789 --token zq40"', [], 'sh -c /usr/local/bin/my-server-v2-production-0123456789 --token ***', [], true],
    ['server "/home/my dir/x 0123456789abcdef0123456789abcdef01234567"', [], 'server /home/my dir/x ***', [], true],
    ['server "notapath Projects/tools/mcp-server-v2/bin/run-server-production"', [], 'server notapath ***', [], true],
  ])
})

test('--token=, API_KEY=, ghp_ and --token followed by its value as args entries without quote characters are shown as before answer 141a; a quoted path with blanks, a quoted plain word and an apostrophe are shown as written; an entry of only a quote after a quoted hiding flag is hidden', () => {
  const asWritten = ['"C:/My Files/some/long/path/without/dots/v2"', '"hello"', "--name=O'Brien"]
  expectRows([
    ['server', ['--token=zq32', 'API_KEY=zq33', 'ghp_zq31'], 'server', ['--token=***', 'API_KEY=***', '***'], true],
    ['server', ['--token', 'zq30', '--port', '1'], 'server', ['--token', '***', '--port', '1'], true],
    ['server', asWritten, 'server', asWritten, false],
    ['server "--token"', ['"', '--port', '1'], 'server "--token"', ['***', '--port', '1'], true],
  ])
})

test('an args entry with blanks is one argument judged part by part: after a hiding flag it is hidden whole; a flag inside hides the next part and the quotes go; one that hides nothing keeps its quotes', () => {
  expectRows([
    ['server', ['"--token zq34"', '"my secret zq35"'], 'server', ['--token ***', '"my secret zq35"'], true],
    ['server "--token"', ['"zq36 a b"'], 'server "--token"', ['***'], true],
    ['server', ['--to"ken', '"zq37 a b"'], 'server', ['--to"ken', '***'], true],
    ['server', ['"https://u:zq38@h.test/x"'], 'server', ['https://***@h.test/x'], true],
  ])
})

test('an auth scheme word in one args entry hides the next entry, and that counts as masked', () => {
  expectRows([['server', ['Bearer', 'zq39'], 'server', ['Bearer', '***'], true]])
})

test('a quoted token shape is hidden: a ghp_ word and a 40-character hex word', () => {
  expectRows([
    ['server "ghp_zq24"', [], 'server ***', [], true],
    ['server "0123456789abcdef0123456789abcdef01234567"', [], 'server ***', [], true],
  ])
})
