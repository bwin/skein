#!/usr/bin/env node
// Summarise a capture: message mix, subagent tree, per-branch timing, tool calls, result stats.
// Usage: node scripts/analyze.mjs fixtures/baseline-2turns.jsonl [...]
import { readFileSync } from 'node:fs';
import path from 'node:path';

const files = process.argv.slice(2);
if (!files.length) { console.error('usage: analyze.mjs <file.jsonl> [...]'); process.exit(1); }

const TASK_TOOLS = new Set(['Task', 'Agent']);

function trunc(s, n = 160) {
  const one = String(s ?? '').replace(/\s+/g, ' ').trim();
  return one.length > n ? one.slice(0, n - 1) + '…' : one;
}

function contentBlocks(msg) {
  const c = msg?.content;
  if (typeof c === 'string') return [{ type: 'text', text: c }];
  return Array.isArray(c) ? c : [];
}

function report(file) {
  const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const out = [];
  const types = new Map();
  const subtypes = new Map();
  const unknown = new Set();
  const toolUses = new Map();          // id -> { name, parent, input, t }
  const toolResults = new Map();       // tool_use_id -> { t, chars, isError }
  const branchEvents = new Map();      // parent|'root' -> { n, first, last }
  const branchText = new Map();        // parent|'root' -> string[]
  let init = null, result = null;
  let unparsed = 0;
  let prevParent;

  lines.forEach((line, i) => {
    let j;
    try { j = JSON.parse(line); } catch { unparsed++; return; }
    // arrival time is not in the raw line; recover it from the sidecar when present
    types.set(j.type, (types.get(j.type) ?? 0) + 1);
    if (j.type === 'system' && j.subtype) subtypes.set(`system/${j.subtype}`, (subtypes.get(`system/${j.subtype}`) ?? 0) + 1);
    if (!['system', 'assistant', 'user', 'stream_event', 'result', 'control_request', 'control_response', 'rate_limit_event'].includes(j.type)) unknown.add(j.type);

    if (j.type === 'system' && j.subtype === 'init') init = j;
    if (j.type === 'result') result = j;

    const parent = j.parent_tool_use_id ?? 'root';
    const b = branchEvents.get(parent) ?? { n: 0, first: null, last: null };
    b.n += 1; b.first ??= null; b.last = i;
    branchEvents.set(parent, b);
    if (prevParent !== undefined && parent !== prevParent) b.switches = (b.switches ?? 0) + 1;
    prevParent = parent;

    const msg = j.message;
    if (j.type === 'assistant' && msg) {
      for (const blk of contentBlocks(msg)) {
        if (blk.type === 'tool_use') {
          toolUses.set(blk.id, { name: blk.name, parent: j.parent_tool_use_id ?? null, input: blk.input ?? {}, t: i });
        } else if (blk.type === 'text') {
          branchText.set(parent, [...(branchText.get(parent) ?? []), blk.text]);
        }
      }
    }
    if (j.type === 'user' && msg) {
      for (const blk of contentBlocks(msg)) {
        if (blk.type === 'tool_result') {
          const size = typeof blk.content === 'string' ? blk.content.length
            : Array.isArray(blk.content) ? blk.content.reduce((a, x) => a + (x.text?.length ?? 0), 0) : 0;
          toolResults.set(blk.tool_use_id, { t: i, chars: size, isError: !!blk.is_error });
        }
      }
    }
  });

  // per-branch arrival timing from the sidecar
  const arrivalPath = file.replace(/\.jsonl$/, '.arrivals.jsonl');
  let arrivals = [];
  try { arrivals = readFileSync(arrivalPath, 'utf8').split('\n').filter(Boolean).map(JSON.parse); } catch { /* optional */ }
  const tByIndex = arrivals.map((a) => a.t);
  const parentByIndex = arrivals.map((a) => a.parent ?? 'root');

  const parentOf = (id) => toolUses.get(id)?.parent ?? null;
  const depthOf = (key) => {
    if (key === 'root') return 0;
    let d = 0, cur = key;
    const seen = new Set();
    while (cur && !seen.has(cur)) { seen.add(cur); d++; cur = parentOf(cur); }
    return d;
  };

  const branchKeys = [...branchEvents.keys()];
  const depths = branchKeys.map(depthOf);
  const maxDepth = Math.max(...depths);

  const taskCalls = [...toolUses.entries()].filter(([, u]) => TASK_TOOLS.has(u.name));
  const toolCounts = {};
  for (const [, u] of toolUses) if (!TASK_TOOLS.has(u.name)) toolCounts[u.name] = (toolCounts[u.name] ?? 0) + 1;

  // true overlap between sibling branches using arrival times
  const branchWindows = branchKeys.filter((k) => k !== 'root').map((k) => {
    const idx = arrivals.filter((a) => (a.parent ?? 'root') === k).map((a) => a.t);
    return { key: k, start: Math.min(...idx), end: Math.max(...idx) };
  }).filter((w) => Number.isFinite(w.start));
  let maxOverlap = 0, overlapPair = null;
  for (let i = 0; i < branchWindows.length; i++) for (let k = i + 1; k < branchWindows.length; k++) {
    const ov = Math.min(branchWindows[i].end, branchWindows[k].end) - Math.max(branchWindows[i].start, branchWindows[k].start);
    if (ov > maxOverlap) { maxOverlap = ov; overlapPair = [branchWindows[i].key, branchWindows[k].key]; }
  }

  out.push(`## ${path.relative(process.cwd(), file)}`);
  out.push(`events ${lines.length}${unparsed ? ` (unparsed ${unparsed})` : ''}; types ${[...types].map(([k, v]) => `${k}:${v}`).join(' ')}`);
  if (unknown.size) out.push(`UNKNOWN TYPES: ${[...unknown].join(', ')}`);
  if (init) out.push(`init: model=${init.model} permissionMode=${init.permissionMode} cwd=${init.cwd}`);
  if (init?.tools) out.push(`tools(${init.tools.length}): ${init.tools.join(' ')}`);
  if (init?.mcp_servers?.length) out.push(`mcp: ${init.mcp_servers.map((m) => m.name ?? m).join(', ')}`);
  out.push(`branches: ${branchKeys.length}, maxDepth ${maxDepth} (roots=${branchKeys.filter((k) => depthOf(k) === 0).length})`);

  for (const k of branchKeys.sort((a, b) => depthOf(a) - depthOf(b))) {
    const d = depthOf(k);
    const spawn = k !== 'root' ? toolUses.get(k) : null;
    const win = branchWindows.find((w) => w.key === k);
    const texts = (branchText.get(k) ?? []).join('\n');
    const label = spawn ? `${spawn.name}[${trunc(spawn.input.description ?? spawn.input.prompt, 40)}]` : 'root';
    out.push(`  ${'  '.repeat(d)}${k === 'root' ? 'root' : k.slice(0, 12)} ${d > 0 ? `depth=${d} ` : ''}${label}` +
      ` ev=${branchEvents.get(k).n}` +
      (win ? ` win=${(win.start / 1000).toFixed(1)}-${(win.end / 1000).toFixed(1)}s` : '') +
      ` text=${texts.length}ch`);
    if (texts) out.push(`  ${'  '.repeat(d)}   “${trunc(texts, 200)}”`);
  }

  out.push(`tool calls: ${Object.entries(toolCounts).map(([k, v]) => `${k}x${v}`).join(', ') || 'none'}`);
  for (const [id, u] of taskCalls) {
    const res = toolResults.get(id);
    out.push(`  ${u.name} ${id.slice(0, 12)} parent=${u.parent ?? 'root'} depth=${depthOf(id)} desc="${trunc(u.input.description ?? '', 50)}"` +
      ` prompt=${(u.input.prompt ?? '').length}ch result=${res ? `${res.chars}ch${res.isError ? ' ERROR' : ''}` : 'PENDING'}`);
  }
  const pending = [...toolUses.keys()].filter((id) => !toolResults.has(id) && !TASK_TOOLS.has(toolUses.get(id).name));
  if (pending.length) out.push(`tool calls without result: ${pending.length}`);

  if (parentByIndex.length !== lines.length) out.push(`WARN arrivals ${parentByIndex.length} != lines ${lines.length}`);
  const switches = parentByIndex.reduce((a, p, i) => a + (i > 0 && p !== parentByIndex[i - 1] ? 1 : 0), 0);
  out.push(`parent switches in stream: ${switches}`);
  if (overlapPair) out.push(`max branch overlap: ${(maxOverlap / 1000).toFixed(1)}s between ${overlapPair.map((k) => k.slice(0, 12)).join(' & ')}`);

  if (result) {
    out.push(`result: subtype=${result.subtype} turns=${result.num_turns} dur=${(result.duration_ms / 1000).toFixed(1)}s cost=$${(result.total_cost_usd ?? 0).toFixed(2)}` +
      ` out_tokens=${result.usage?.output_tokens ?? '?'} is_error=${result.is_error}`);
    if (result.subagent_stats) out.push(`subagent_stats: ${JSON.stringify(result.subagent_stats)}`);
    if (result.permission_denials?.length) out.push(`permission_denials: ${JSON.stringify(result.permission_denials)}`);
    out.push(`final text: “${trunc(result.result, 240)}”`);
  }
  return out.join('\n');
}

for (const f of files) {
  try { console.log(report(f)); console.log(''); } catch (e) { console.log(`## ${f}\nERROR: ${e.message}\n`); }
}
