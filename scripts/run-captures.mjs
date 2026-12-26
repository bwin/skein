#!/usr/bin/env node
// The capture matrix. Each entry is one claude session, recorded to fixtures/.
// Usage: node scripts/run-captures.mjs [name ...] [--force]
//
// The prompts stand in scripts/scrub/stories.mjs; the sessions work on a copy of
// scripts/scrub/HARVEST.md in this folder. A recording holds data of this machine and of
// the signed-in account. Before a commit it goes through the scrub script, which gives it
// made-up content and leaves only its structure and timing:
//   node scripts/scrub-capture.mjs <name>
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { STORIES } from './scrub/stories.mjs';

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--'));

const RUNS = [
  {
    name: 'baseline-2turns',
    mode: 'default',
    extra: [],
  },
  {
    name: 'subagent-plain',
    mode: 'default',
    extra: [],
  },
  {
    name: 'subagent-forwarded',
    mode: 'default',
    extra: ['--forward-subagent-text'],
  },
  {
    name: 'concurrent-2',
    mode: 'default',
    extra: ['--forward-subagent-text'],
  },
  {
    name: 'deep-3',
    mode: 'default',
    extra: ['--forward-subagent-text'],
  },
  {
    name: 'permission-bash',
    mode: 'manual',
    extra: [],
  },
  {
    name: 'permission-mcp',
    mode: 'default',
    extra: ['--mcp-config', 'fixtures/mcp-permissions.json', '--strict-mcp-config',
      '--permission-prompt-tool', 'mcp__permissions__request_approval'],
  },
  {
    name: 'permission-subagent',
    mode: 'default',
    extra: ['--mcp-config', 'fixtures/mcp-permissions.json', '--strict-mcp-config',
      '--permission-prompt-tool', 'mcp__permissions__request_approval'],
  },
  {
    name: 'permission-deny',
    mode: 'default',
    extra: ['--mcp-config', 'fixtures/mcp-permissions-deny.json', '--strict-mcp-config',
      '--permission-prompt-tool', 'mcp__permissions__request_approval'],
  },
  {
    name: 'permission-queue',
    mode: 'default',
    extra: ['--mcp-config', 'fixtures/mcp-permissions-slow.json', '--strict-mcp-config',
      '--permission-prompt-tool', 'mcp__permissions__request_approval', '--forward-subagent-text'],
  },
  {
    name: 'permission-denyfirst',
    mode: 'default',
    extra: ['--mcp-config', 'fixtures/mcp-permissions-denyfirst.json', '--strict-mcp-config',
      '--permission-prompt-tool', 'mcp__permissions__request_approval', '--forward-subagent-text'],
  },
];

const todo = RUNS.filter((r) => only.length === 0 || only.includes(r.name));
const tmp = mkdtempSync(path.join(os.tmpdir(), 'skein-capture-'));
mkdirSync(path.join(process.cwd(), 'fixtures'), { recursive: true });
// allow-captures write these into the repo root; start clean so a rerun is readable
const WRITTEN = ['gate-note.txt', 'shed-note.txt', 'row-13.txt', 'tag-2.txt', 'tag-5.txt', 'label-2.txt', 'label-5.txt', 'ditch.txt'];
const inRoot = (file) => path.join(process.cwd(), file);
for (const file of WRITTEN) rmSync(inRoot(file), { force: true });
copyFileSync(new URL('./scrub/HARVEST.md', import.meta.url), inRoot('HARVEST.md'));

for (const run of todo) {
  const meta = path.join('fixtures', `${run.name}.meta.json`);
  if (existsSync(meta) && !force) { console.log(`skip ${run.name} (exists)`); continue; }
  const turnsFile = path.join(tmp, `${run.name}.json`);
  writeFileSync(turnsFile, JSON.stringify(STORIES[run.name].turns, null, 2));
  const argv = [
    'scripts/capture.mjs',
    '--name', run.name,
    '--turns-file', turnsFile,
    '--mode', run.mode,
    '--args-json', JSON.stringify(run.extra),
  ];
  console.log(`\n=== ${run.name} (mode=${run.mode}${run.extra.length ? ', ' + run.extra.join(' ') : ''}) ===`);
  const started = Date.now();
  const res = spawnSync(process.execPath, argv, { stdio: 'inherit', timeout: 600000 });
  console.log(`--- ${run.name}: exit=${res.status} wall=${Math.round((Date.now() - started) / 1000)}s`);
}

rmSync(tmp, { recursive: true, force: true });
rmSync(inRoot('HARVEST.md'), { force: true });
console.log('\nBefore a commit: node scripts/scrub-capture.mjs <name> for every new recording.');
