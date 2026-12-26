#!/usr/bin/env node
// One capture: spawn `claude` in stream-json mode, drive N user turns, record raw stdout.
// Usage:
//   node scripts/capture.mjs --name baseline --turns-file turns.json [--mode default]
//        [--cwd DIR] [--outdir fixtures] [--timeout 420000] [--args-json '["--forward-subagent-text"]']
//
// Writes: <name>.jsonl (raw stdout), <name>.arrivals.jsonl (per-line arrival time),
//         <name>.stderr.log, <name>.meta.json
// The files hold data of this machine and of the signed-in account. Run
// `node scripts/scrub-capture.mjs <name>` on them before they are committed.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import readline from 'node:readline';

const argv = process.argv.slice(2);
const get = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };

const name = get('name');
if (!name) throw new Error('--name is required');
const rawTurns = JSON.parse(readFileSync(get('turns-file'), 'utf8').replace(/^\uFEFF/, ''));
const turns = rawTurns.map((t) => (typeof t === 'string' ? { text: t } : t));
const cwd = path.resolve(get('cwd', process.cwd()));
const outDir = path.resolve(get('outdir', 'fixtures'));
mkdirSync(outDir, { recursive: true });

const mode = get('mode', 'default');
const timeoutMs = Number(get('timeout', '420000'));
const extra = get('args-file')
  ? JSON.parse(readFileSync(get('args-file'), 'utf8').replace(/^\uFEFF/, ''))
  : JSON.parse(get('args-json', '[]'));
const bin = get('bin', 'claude.exe');
const resume = get('resume', null);
const omitVerbose = argv.includes('--omit-verbose');
const sessionId = get('session', randomUUID());
const startedAt = new Date();

const spawnArgv = [
  '-p',
  '--input-format', 'stream-json',
  '--output-format', 'stream-json',
  ...(omitVerbose ? [] : ['--verbose']),
  '--include-partial-messages',
  '--permission-mode', mode,
  ...(resume ? ['--resume', resume] : ['--session-id', sessionId]),
  ...extra,
];

// Never let the child bill an API key that happens to be in the parent env.
const env = { ...process.env };
for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_MODEL',
  'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']) delete env[k];

const outPath = path.join(outDir, `${name}.jsonl`);
const arrivalPath = path.join(outDir, `${name}.arrivals.jsonl`);
const errPath = path.join(outDir, `${name}.stderr.log`);
const out = createWriteStream(outPath, { encoding: 'utf8' });
const arrivals = createWriteStream(arrivalPath, { encoding: 'utf8' });
const err = createWriteStream(errPath, { encoding: 'utf8' });

const child = spawn(bin, spawnArgv, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
const t0 = performance.now();
const lineT = () => Math.round(performance.now() - t0);

let lineNo = 0;
let finished = false;
let killed = null;
let turnIdx = 0;

child.stderr.pipe(err);

const rl = readline.createInterface({ input: child.stdout });
rl.on('line', (line) => {
  out.write(line + '\n');
  let type = 'unparsed', parent = null, uuid = null;
  try {
    const j = JSON.parse(line);
    type = j.type ?? '?';
    parent = j.parent_tool_use_id ?? null;
    uuid = j.uuid ?? null;
  } catch { /* keep raw; analysis will flag it */ }
  arrivals.write(JSON.stringify({ i: lineNo++, t: lineT(), type, parent, uuid }) + '\n');
  if (type === 'result') advance();
});

function sendTurn() {
  if (finished || turnIdx >= turns.length) return;
  const msg = { type: 'user', message: { role: 'user', content: [{ type: 'text', text: turns[turnIdx].text }] } };
  child.stdin.write(JSON.stringify(msg) + '\n');
}

function advance() {
  if (finished) return;
  turnIdx += 1;
  if (turnIdx < turns.length) {
    const delay = Number(turns[turnIdx]?.afterMs ?? 750);
    setTimeout(sendTurn, delay);
  } else setTimeout(() => finish(0), 1200);
}

function finish(code) {
  if (finished) return;
  finished = true;
  try { child.stdin.end(); } catch { /* already closed */ }
  setTimeout(() => { try { child.kill(); } catch { /* gone */ } }, 1500);
  writeMeta(code);
}

function writeMeta(code) {
  const size = (p) => { try { return statSync(p).size; } catch { return null; } };
  writeFileSync(path.join(outDir, `${name}.meta.json`), JSON.stringify({
    name, cwd, sessionId: resume ? null : sessionId, resume, mode, extra,
    argv: spawnArgv,
    turns,
    startedAt: startedAt.toISOString(),
    durationMs: lineT(),
    exitCode: code,
    killedBy: killed,
    files: { jsonl: outPath, bytes: size(outPath), events: lineNo },
  }, null, 2));
}

const timer = setTimeout(() => { killed = 'timeout'; child.kill(); }, timeoutMs);

child.on('exit', (code) => {
  clearTimeout(timer);
  if (!finished) { finished = true; writeMeta(code); }
  out.end(); arrivals.end(); err.end();
});

child.on('error', (e) => {
  clearTimeout(timer);
  err.write(`spawn error: ${e.message}\n`);
  if (!finished) { finished = true; writeMeta(-1); }
  out.end(); arrivals.end(); err.end();
});

setTimeout(sendTurn, 300);
