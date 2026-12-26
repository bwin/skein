// The one invented document that the made-up sessions read, search and count,
// and everything they report about it. Every number is computed from the text,
// so an answer always agrees with the tool result it stands on.
import { readFileSync } from 'node:fs';

export const FILE = 'HARVEST.md';
export const TEXT = readFileSync(new URL(FILE, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const rows = TEXT.split('\n').slice(0, -1);

export const LINES = rows.length;
export const BLANK = rows.filter((row) => row.trim() === '').length;
export const FILLED = LINES - BLANK;

/** Text the way the Read tool shows it: numbered, with the empty last line. */
export const numbered = (text) => text.split('\n').map((row, i) => `${i + 1}\t${row}`).join('\n');

/** `grep -o`: every match with its line number. */
export function matches(word, { ignoreCase = false, whole = false } = {}) {
  const pattern = new RegExp(whole ? `\\b${word}\\b` : word, ignoreCase ? 'gi' : 'g');
  return rows.flatMap((row, i) => [...row.matchAll(pattern)].map((m) => ({ line: i + 1, text: m[0] })));
}
export const grepOutput = (found) => found.map((m) => `${m.line}:${m.text}`).join('\n');

const fences = rows.flatMap((row, i) => (row.startsWith('```') ? [i + 1] : []));
export const FENCE = `${fences[0]}-${fences[1]}`;
export const HEADINGS = rows.flatMap((row, i) => {
  const m = /^(#{1,6}) (.*)$/.exec(row);
  return m && !(i + 1 > fences[0] && i + 1 < fences[1]) ? [{ line: i + 1, level: m[1].length, text: m[2], raw: row }] : [];
});
export const RULES = rows.flatMap((row, i) => (row === '---' ? [i + 1] : []));
export const TABLE_RULE = rows.findIndex((row) => row.startsWith('|---')) + 1;

/** `tail -c <count> | od -c` */
export function lastBytes(count) {
  const bytes = [...Buffer.from(TEXT).subarray(-count)];
  const shown = bytes.map((b) => (b === 10 ? '\\n' : String.fromCharCode(b)).padStart(4)).join('');
  return `0000000${shown}\n${count.toString(8).padStart(7, '0')}`;
}
