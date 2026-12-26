#!/usr/bin/env node
// Turns a recorded session into a made-up one with the same structure, so that it can be
// committed. Kept: the order, type and fields of every line, the nesting of agents, the
// refused calls, the number of pieces a text is streamed in, and the arrival times.
// Made up: prompts, answers, tool inputs and results, ids, paths, installed lists, dates,
// tokens and costs. The content stands in scripts/scrub/stories.mjs, by position; a
// recording without a story there, or with a field no rule knows, is an error.
// Running it on its own output changes nothing.
//
// Usage: node scripts/scrub-capture.mjs [name ...] [--dir fixtures] [--out DIR] [--check]
//   --out    write to another folder; by default the recording itself is replaced
//   --check  write nothing; exit 1 when a file is not already the made-up version
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { STORIES } from './scrub/stories.mjs';
import { createScrub } from './scrub/transform.mjs';

const argv = process.argv.slice(2);
const option = (key, fallback) => { const i = argv.indexOf(`--${key}`); return i >= 0 ? argv.splice(i, 2)[1] : fallback; };
const dir = path.resolve(option('dir', 'fixtures'));
const out = path.resolve(option('out', dir));
const check = argv.includes('--check');
const names = argv.filter((arg) => !arg.startsWith('--'));

const read = (file) => readFileSync(path.join(dir, file), 'utf8');
const parseLines = (text) => text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
const jsonLines = (values) => values.map((value) => `${JSON.stringify(value)}\n`).join('');

/** The made-up files of one recording, with the line endings it had: name -> text. */
function scrub(name) {
  const story = STORIES[name];
  if (!story) throw new Error(`${name}: write a story for it in scripts/scrub/stories.mjs first`);
  const events = parseLines(read(`${name}.jsonl`));
  const made = createScrub(name, story, STORIES, events, JSON.parse(read(`${name}.meta.json`)));
  const text = jsonLines(events.map(made.event));
  const files = {
    [`${name}.jsonl`]: text,
    [`${name}.arrivals.jsonl`]: jsonLines(parseLines(read(`${name}.arrivals.jsonl`)).map(made.arrival)),
    [`${name}.meta.json`]: JSON.stringify(made.metaFile(Buffer.byteLength(text)), null, 2),
  };
  if (story.log && existsSync(path.join(dir, story.log))) files[story.log] = jsonLines(made.log(parseLines(read(story.log))));
  const errors = read(`${name}.stderr.log`).trim();
  if (errors && errors !== STORIES[name].stderr) throw new Error(`${name}: the stderr log has a text that its story does not name`);
  return Object.fromEntries(Object.entries(files).map(([file, value]) => {
    const before = read(file);
    const body = /\n$/.test(before) || before === '' ? value : value.replace(/\n$/, '');
    return [file, before.includes('\r\n') ? body.replace(/\n/g, '\r\n') : body];
  }));
}

if (!check) mkdirSync(out, { recursive: true });
let different = 0;
// All of them are made before the first one is written: an error leaves every file as it was.
const made = (names.length ? names : Object.keys(STORIES)).map((name) => [name, Object.entries(scrub(name))]);
for (const [name, files] of made) {
  const changed = files.filter(([file, text]) => text !== read(file)).map(([file]) => file);
  different += changed.length;
  if (!check) for (const [file, text] of files) if (out !== dir || changed.includes(file)) writeFileSync(path.join(out, file), text);
  console.log(`${name}: ${changed.length ? `${changed.length} of ${files.length} files ${check ? 'are not the made-up version' : 'made up'}` : 'nothing to change'}`);
}
if (check && different) process.exitCode = 1;
