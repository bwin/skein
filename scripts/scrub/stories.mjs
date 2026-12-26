// The made-up content of every recorded session, by position: which prompt, tool
// call, tool result and answer stands where. Nothing in here comes from a recording.
//
// A story: `n` numbers the session's invented ids, `start` is its invented start,
// `turns` the prompts, `tools` the calls of the main thread in order, `texts` its
// answers in order. An agent call carries its own `tools` and its `report`.
// `result` is what the tool answered; for a refused or failed call it is the message.
import {
  BLANK, FENCE, FILE, FILLED, HEADINGS, LINES, RULES, TABLE_RULE, TEXT, grepOutput, matches,
} from './harvest.mjs';
import { longConcurrency } from './long-story.mjs';
import { WORK, WORK_URL, agent, bash, glob, powershell, readFile, writeFile } from './calls.mjs';

const DOC = `${WORK}\\${FILE}`;
const DOC_URL = `${WORK_URL}/${FILE}`;
const readDoc = () => readFile(FILE, TEXT);

/* ---- counting two words, one agent each ---- */

function countWord(word) {
  const any = matches(word, { ignoreCase: true });
  const exact = matches(word, { whole: true });
  const capital = any.filter((m) => m.text !== word);
  const grep = (pattern, found, extra) => ({
    input: { pattern, path: DOC, output_mode: 'content', '-o': true, ...extra, head_limit: 0 },
    result: grepOutput(found),
  });
  return {
    any: any.length,
    exact: exact.length,
    grepAny: grep(word, any, { '-i': true }),
    grepExact: grep(`\\b${word}\\b`, exact),
    prompt:
      `How often does the word '${word}' occur in ${DOC}? Give two numbers. First: every occurrence, upper or lower case, ` +
      `also inside a longer word, and two on one line are two. Second: only the bare lower-case word (pattern \\b${word}\\b). ` +
      'Use the Grep tool with output_mode "content" and -o true so that each match is a line of its own, and set head_limit to 0 ' +
      'so that nothing is cut off. Do not estimate and do not count by eye. Say so plainly if the notes are not there. ' +
      'Change nothing in the folder; this is a question about the harvest notes and not a request to tidy them up.',
    report:
      `Counted in \`${DOC}\`:\n\n` +
      `- **Every occurrence of "${word}", any case:** ${any.length}, of which ${capital.length} with a capital letter.\n` +
      `- **The bare lower-case word (\`\\b${word}\\b\`):** ${exact.length}.\n\n` +
      `The matches are spread over ${new Set(any.map((m) => m.line)).size} lines, the first on line ${any[0].line} and the last on ` +
      `line ${any.at(-1).line}. Grep listed each match separately, so two on one line are two.\n\n` +
      `The other ${any.length - exact.length} are capitalised or part of a longer word.`,
  };
}
const row = countWord('row');
const graft = countWord('graft');

/* ---- a line count, two agents deep ---- */

const WC = `wc -l "${DOC_URL}"`;
const PS_COUNT = `(Get-Content "${DOC}" | Measure-Object -Line).Lines`;
const PS_PIPE = `Get-Content "${DOC}" | Measure-Object -Line | Select-Object -ExpandProperty Lines`;
const BLANKS = `grep -c '' "${DOC_URL}"; grep -c '^$' "${DOC_URL}"`;
const BLANKS_VAR = `notes="${DOC_URL}"; grep -c '' "$notes"; grep -c '^$' "$notes"`;
const NO_SUBEXPRESSION = 'Command contains subexpressions $()';
const NO_VARIABLE = "A variable set in this command can't be checked before it runs";

const innerCount = agent({
  description: 'Count the lines',
  prompt:
    `How many lines has ${DOC}? Count them yourself and pass the job to nobody else.\n\nTry both of these:\n` +
    `- PowerShell: ${PS_COUNT}\n- Bash: ${WC}\n\n` +
    'The two may disagree about blank lines. If they do, find out how many blank lines there are and say which number is the ' +
    'full count.\n\nAnswer with the count, the commands you ran and what each printed. Leave the notes as they are.',
  tools: [
    powershell(PS_COUNT, 'Count the lines with Measure-Object', { result: NO_SUBEXPRESSION }),
    bash(WC, 'Count the lines with wc', { result: `${LINES} ${DOC_URL}` }),
    powershell(PS_PIPE, 'Count the lines with Measure-Object', { result: `${FILLED}` }),
    bash(BLANKS_VAR, 'Count all lines and the blank ones', { result: NO_VARIABLE }),
    bash(BLANKS, 'Count all lines and the blank ones', { result: `${LINES}\n${BLANK}` }),
  ],
  report:
    `1. **Count:** \`${FILE}\` has ${LINES} lines. \`wc -l\` says ${LINES}, \`Measure-Object -Line\` says ${FILLED}.\n\n` +
    `   The difference is the ${BLANK} blank lines, which PowerShell leaves out (${FILLED} + ${BLANK} = ${LINES}).\n\n` +
    `2. **What I ran:**\n   - \`${WC}\` printed \`${LINES} ${DOC_URL}\`\n   - \`${PS_PIPE}\` printed \`${FILLED}\`\n` +
    `   - \`${BLANKS}\` printed:\n     \`\`\`\n     ${LINES}\n     ${BLANK}\n     \`\`\`\n\n` +
    `3. **What was refused:**\n   - the PowerShell form you gave, with \`${NO_SUBEXPRESSION}\`\n` +
    `   - a first try at the blank lines, with \`${NO_VARIABLE}\`\n\nThe notes are unchanged.`,
});

const outerCount = agent({
  description: 'Pass the line count on',
  prompt:
    `This is a job to hand on, not to do. Do not open ${FILE} yourself, not with Read, not with Grep and not from a shell.\n\n` +
    'Start exactly one subagent (subagent_type "general-purpose", run_in_background false) and let it count the lines of ' +
    `${DOC}. Tell it to do the counting itself. Suggest PowerShell \`${PS_COUNT}\` and Bash \`wc -l\`, and ask for the ` +
    'command it used and what the command printed. If the two numbers differ, it should find out why.\n\n' +
    'Wait for its answer. Then tell me:\n(1) the number of lines,\n(2) the command behind that number,\n' +
    '(3) that you passed the job on and did not count.\n\n' +
    'If you cannot start a subagent, stop there and report the error word for word. Do not count the lines yourself in that ' +
    'case, and do not guess a number from the size of the file.',
  tools: [innerCount],
  report:
    `1. **Lines:** ${LINES}, according to the subagent. PowerShell's \`Measure-Object -Line\` gave it ${FILLED}, because it ` +
    `leaves out the ${BLANK} blank lines.\n\n2. **Command:** \`${WC}\`, which printed \`${LINES} ${DOC_URL}\`.\n` +
    `   - The PowerShell form with \`.Lines\` was refused with \`${NO_SUBEXPRESSION}\`; a plain pipeline worked.\n` +
    `   - A separate count of the blank lines confirmed the difference.\n\n` +
    `3. **Passed on:** I started one \`general-purpose\` subagent in the foreground and never opened ${FILE} myself.\n\n` +
    `So ${LINES} is the full count; ${FILLED} is the count without blank lines.`,
});

/* ---- the headings of the notes ---- */

const HEADING_COUNT = `${HEADINGS.length}`;
const HEADING_TURN =
  `Let exactly one subagent collect the markdown headings of ${FILE} and return them as a list. Do not open ${FILE} yourself. ` +
  'Then answer with the number of headings and nothing else.';
const headingPrompt = (last) =>
  `Go through ${DOC} and collect every markdown heading: lines that begin with one to six # characters and a space, and also ` +
  'headings underlined with === or ---. Skip whatever stands inside a fenced code block; a line that begins with # is a comment ' +
  `there. List the headings in the order of the notes, each with its line, its level and its text. ${last} ` +
  'If the notes are missing, say that instead of an empty list.';
const headingNotes =
  `- **Underlined headings:** none. The ${RULES.length} \`---\` lines all follow a blank line, so they are rules. Line ${TABLE_RULE} ` +
  `belongs to a table.\n- **Code blocks:** one, lines ${FENCE}, without a line that begins with \`#\`.`;

const headingsForwarded = agent({
  description: 'Collect the headings',
  prompt: headingPrompt('Finish with one line that reads HEADINGS and the number.'),
  tools: [readDoc()],
  report:
    `\`${DOC}\` has ${HEADING_COUNT} headings:\n\n| Heading | Line | Depth |\n|:--|--:|--:|\n` +
    `${HEADINGS.map((h) => `| \`${h.raw}\` | ${h.line} | ${h.level} |`).join('\n')}\n\n${headingNotes}\n\nHEADINGS ${HEADING_COUNT}`,
});
const headingsPlain = agent({
  description: 'Collect the headings',
  prompt: headingPrompt('Give the total at the end.'),
  tools: [readDoc()],
  report:
    `\`${DOC}\` has ${HEADING_COUNT} headings.\n\n| No. | At line | Depth | Heading |\n|--:|--:|--:|:--|\n` +
    `${HEADINGS.map((h, i) => `| ${i + 1} | ${h.line} | H${h.level} | \`${h.text}\` |`).join('\n')}\n\n` +
    `**Total: ${HEADING_COUNT}**, ${[1, 2, 3].map((l) => `${HEADINGS.filter((h) => h.level === l).length} H${l}`).join(', ')}.\n\n${headingNotes}`,
});

/* ---- two agents write one label each ---- */

const labelTurn = (a, b, last) =>
  `Start two subagents at once, in one message. The first creates ${a} with the single line: Amber Bell. ` +
  `The second creates ${b} with the single line: Pond Russet. ${last}`;
const labelPrompt = (file, text, rest) =>
  `Write the row label ${WORK}\\${file}. It holds one line and nothing more: ${text}\n${rest}`;
const CHECK = 'Leave every other label alone. Read the label back afterwards and tell me its full path and what it says.';
const WRITE_ONLY = 'Use the Write tool and stop after that. Tell me the full path and whether the label was written.';
const FIRST_DENIED = 'user rejected: the first request is always denied';

const LIST_LABELS = `cd "${WORK_URL}" && ls -l label-*.txt && head label-*.txt`;
const SHOW_TAGS = 'for t in tag-2.txt tag-5.txt; do test -f "$t" && echo "$t says $(cat "$t")" || echo "$t is missing"; done';

const DENIED_ROW = 'user rejected: this row is closed for the season';
const NO_COMMITS = "Exit code 128\nfatal: your current branch 'main' does not have any commits yet";

const HEADINGS_TOLD =
  `The subagent found ${HEADING_COUNT} headings in ${FILE}: the title on line 1, ${HEADINGS.filter((h) => h.level === 2).length} ` +
  `numbered sections and the ${HEADINGS.filter((h) => h.level === 3).length} days of the harvest week under section 6, with none ` +
  'of them underlined and none hidden in the one code block.';

export const STORIES = {
  'baseline-2turns': {
    n: 1, start: '2026-03-02T09:00:00.000Z',
    turns: [
      `Open ${FILE} in this folder and tell me in one sentence what section 3 says.`,
      'From memory, without opening the notes again: which row numbers does section 3 name? Only the numbers, with commas.',
    ],
    tools: [readDoc()],
    texts: [
      'Section 3 ranks the five rows that have to be picked first, from the ripe Amber Bell in row 2 down to the first crop of ' +
      'Wall Queen in row 11, says for each one why it cannot wait, and asks for the first two to be finished before the weekend.',
      '2, 5, 7, 8, 11',
    ],
  },
  'subagent-plain': {
    n: 2, start: '2026-03-02T09:20:00.000Z', turns: [HEADING_TURN], tools: [headingsPlain], texts: [HEADING_COUNT],
  },
  'subagent-forwarded': {
    n: 3, start: '2026-03-02T09:40:00.000Z', turns: [HEADING_TURN], tools: [headingsForwarded], texts: [HEADING_COUNT],
  },
  'concurrent-2': {
    n: 4, start: '2026-03-02T10:00:00.000Z',
    turns: [
      `Start two subagents at once, in one message. The first counts the word 'row' in ${FILE}, the second counts the word ` +
      `'graft' in ${FILE}. Do not open the notes yourself. Give me both numbers when they are back.`,
    ],
    tools: [
      agent({
        description: "Count 'row' in the notes", prompt: row.prompt, report: row.report,
        tools: [row.grepAny, row.grepExact, glob(FILE, WORK)],
      }),
      agent({
        description: "Count 'graft' in the notes", prompt: graft.prompt, report: graft.report,
        tools: [graft.grepAny, graft.grepExact],
      }),
    ],
    texts: [
      `The two subagents counted in \`${FILE}\` side by side; I did not open it.\n\n` +
      '| Word | Every occurrence, any case | Bare lower-case word |\n|---|---|---|\n' +
      `| \`row\` | ${row.any} | ${row.exact} |\n| \`graft\` | ${graft.any} | ${graft.exact} |\n\n` +
      'The first column also counts capitals and longer words such as `rows` or `Grafting`; the second one does not.',
    ],
  },
  'deep-3': {
    n: 5, start: '2026-03-02T10:20:00.000Z',
    turns: [
      `Start one subagent and have it start a subagent of its own; that one counts the lines of ${FILE}. Tell me the number that ` +
      `comes back up. Nobody but the last one opens ${FILE}.`,
    ],
    tools: [outerCount],
    texts: [
      `${FILE} has **${LINES} lines**.\n\nThe number came up through two levels: my subagent started one of its own, and that one ` +
      `ran \`wc -l\`. Neither I nor my subagent opened the notes.\n\nPowerShell counted ${FILLED} on the way, because it leaves out ` +
      `blank lines. The notes have ${BLANK} of those, so ${LINES} is the full count.`,
    ],
  },
  'permission-bash': {
    n: 6, start: '2026-03-02T10:40:00.000Z',
    turns: ['Show me what this command prints: git log --oneline -3'],
    tools: [powershell('git log --oneline -3', 'Show the last three commits', { result: NO_COMMITS })],
    texts: [
      `Git stopped with exit code 128:\n\n\`\`\`\n${NO_COMMITS.split('\n')[1]}\n\`\`\`\n\nNothing has been committed in \`${WORK}\` ` +
      'yet, so there is no history to show.',
    ],
  },
  'permission-mcp': {
    n: 7, start: '2026-03-02T11:00:00.000Z',
    turns: ['Create the file gate-note.txt in this folder with the single line: the pond gate stays shut. Then tell me if it is there.'],
    tools: [writeFile('gate-note.txt', 'the pond gate stays shut\n'), glob('gate-note.txt', WORK)],
    texts: [`It is there: \`${WORK}\\gate-note.txt\`, with the single line \`the pond gate stays shut\`.`],
  },
  'permission-subagent': {
    n: 8, start: '2026-03-02T11:20:00.000Z',
    turns: ['Let exactly one subagent create the file shed-note.txt with the single line: the rain gauge reads low. Then check that it is there.'],
    tools: [
      agent({
        description: 'Write the shed note',
        prompt:
          `Write the note ${WORK}\\shed-note.txt. It holds one line and nothing more:\n\nthe rain gauge reads low\n\n${WRITE_ONLY}`,
        tools: [writeFile('shed-note.txt', 'the rain gauge reads low\n')],
        report: `The note is written.\n\n- Path: \`${WORK}\\shed-note.txt\`\n- Text: \`the rain gauge reads low\`, one line\n\nI touched nothing else.`,
      }),
      readFile('shed-note.txt', 'the rain gauge reads low\n'),
    ],
    texts: [`The note is there. The subagent wrote \`${WORK}\\shed-note.txt\`, and I read it myself: \`the rain gauge reads low\`.`],
  },
  'permission-deny': {
    n: 9, start: '2026-03-02T11:40:00.000Z', log: 'permission-mcp.log',
    turns: ['Create a file named row-13.txt with the line: plant here next year. Then tell me exactly how it went.'],
    tools: [{ ...writeFile('row-13.txt', 'plant here next year\n'), result: DENIED_ROW }],
    texts: [
      `There is no \`row-13.txt\`. I asked once to write \`${WORK}\\row-13.txt\` with the line \`plant here next year\`, and the ` +
      `request was turned down before anything was written. The answer was: \`${DENIED_ROW}\`.\n\nI left it at that and did not ` +
      'look for a way around the refusal. I have not listed the folder either, so I know this from the refusal and not from a look at the disk.',
    ],
  },
  'resume-after-subagent': {
    n: 10, start: '2026-03-02T12:00:00.000Z', resumes: 'subagent-forwarded',
    turns: ['What did your subagent find earlier? One sentence, please.'], tools: [], texts: [HEADINGS_TOLD],
  },
  'permission-queue': {
    n: 11, start: '2026-03-02T12:20:00.000Z', log: 'permission-queue.log',
    turns: [labelTurn('tag-2.txt', 'tag-5.txt', 'Tell me whether both are there.')],
    tools: [
      agent({
        description: 'Write tag-2.txt', prompt: labelPrompt('tag-2.txt', 'Amber Bell', WRITE_ONLY),
        tools: [writeFile('tag-2.txt', 'Amber Bell\n')],
        report: `The label is written.\n\n- Path: \`${WORK}\\tag-2.txt\`\n- Text: \`Amber Bell\`, one line\n\nThat was all I did.`,
      }),
      agent({
        description: 'Write tag-5.txt', prompt: labelPrompt('tag-5.txt', 'Pond Russet', WRITE_ONLY),
        tools: [writeFile('tag-5.txt', 'Pond Russet\n')],
        report: `Written: \`${WORK}\\tag-5.txt\` now holds the line \`Pond Russet\`.`,
      }),
      {
        ...bash(SHOW_TAGS, 'Show what both tags say', { result: 'tag-2.txt says Amber Bell\ntag-5.txt says Pond Russet' }),
        wire: { command: `cd /c/work/orchard && ${SHOW_TAGS}` },
      },
    ],
    texts: [
      `Both tags are in \`${WORK}\`:\n\n- \`tag-2.txt\` says \`Amber Bell\`\n- \`tag-5.txt\` says \`Pond Russet\`\n\n` +
      'Two subagents wrote them at the same time, and I read both from the disk when they were done.',
    ],
  },
  'subagent-noverbose': {
    n: 12, start: '2026-03-02T12:40:00.000Z', turns: [HEADING_TURN], tools: [], texts: [],
    stderr: 'Error: When using --print, --output-format=stream-json requires --verbose',
  },
  'permission-timeout': {
    n: 13, start: '2026-03-02T13:00:00.000Z', log: 'permission-hang.log',
    turns: ['Create the file ditch.txt with the line: dig at row 9. Then tell me if it is there.'],
    tools: [writeFile('ditch.txt', 'dig at row 9\n'), glob('ditch.txt')],
    texts: [],
  },
  'permission-denyfirst': {
    n: 14, start: '2026-03-02T13:20:00.000Z', log: 'permission-denyfirst.log',
    turns: [labelTurn('label-2.txt', 'label-5.txt', 'Tell me exactly which of the two are there.')],
    tools: [
      agent({
        description: 'Write label-2.txt', prompt: labelPrompt('label-2.txt', 'Amber Bell', CHECK),
        tools: [writeFile('label-2.txt', 'Amber Bell\n'), readFile('label-2.txt', 'Amber Bell\n')],
        report: `The label is written, and I have read it back.\n\n- **Path:** \`${WORK}\\label-2.txt\`\n- **Text:** \`Amber Bell\`, one line\n\nNo other label was touched.`,
      }),
      agent({
        description: 'Write label-5.txt', prompt: labelPrompt('label-5.txt', 'Pond Russet', CHECK),
        thinking: 'My request to write the label was turned down and there is no label yet, so I am asking once more in the same way.\n\n',
        tools: [
          { ...writeFile('label-5.txt', 'Pond Russet\n'), result: FIRST_DENIED },
          { ...readFile('label-5.txt', ''), result: `File does not exist. Note: your current working directory is ${WORK}.` },
          writeFile('label-5.txt', 'Pond Russet\n'),
          readFile('label-5.txt', 'Pond Russet\n'),
        ],
        report:
          `\`${WORK}\\label-5.txt\` is there and says \`Pond Russet\`.\n\nMy first request to write it was turned down with "the first ` +
          'request is always denied". I asked again in the same words and was allowed to. I changed nothing else.',
      }),
      bash(LIST_LABELS, 'List the labels and what they say', {
        result:
          '-rw-r--r-- 1 dev 100001 11 Mar  2 13:20 label-2.txt\n-rw-r--r-- 1 dev 100001 12 Mar  2 13:20 label-5.txt\n' +
          '==> label-2.txt <==\nAmber Bell\n\n==> label-5.txt <==\nPond Russet',
      }),
    ],
    texts: [
      `Both labels are in \`${WORK}\`. I looked at them on the disk after the subagents had finished:\n\n` +
      '- `label-2.txt` says `Amber Bell`\n- `label-5.txt` says `Pond Russet`\n\nThere are no other labels.\n\n' +
      'The second subagent had to ask twice: its first request was turned down with "the first request is always denied", the same ' +
      'request after that was allowed.',
    ],
  },
  'long-concurrency': { n: 15, start: '2026-03-02T13:40:00.000Z', ...longConcurrency('2026-03-02T13:40:00.000Z') },
  'mode-manual-nosettings': {
    n: 16, start: '2026-03-02T14:00:00.000Z', projectSettingsOnly: true,
    turns: ['Answer with this one word: ripe'], tools: [], texts: ['ripe'],
  },
  'background-agent': {
    n: 17, start: '2026-03-02T14:20:00.000Z',
    turns: [
      `Start a subagent with run_in_background set to true. It runs sleep 21 in Bash, then reads ${FILE} and reports how many lines ` +
      'the notes have. End your turn right after starting it, with this one word: started. Do not wait for the subagent.',
      'Has the subagent come back? If so, tell me the number of lines. If not, tell me that it is still busy.',
    ],
    tools: [
      agent({
        description: 'Wait, then count the lines',
        prompt:
          `Two steps, one after the other:\n1. Run this in Bash and let it finish: sleep 21\n2. Open ${DOC} with the Read tool and ` +
          'count its lines. If the notes are not there, tell me that.\n\nAnswer with the number of lines in one short sentence. I ' +
          'do not need to know what the notes say.',
        background: true,
        tools: [bash('sleep 21', 'Let 21 seconds pass', { result: '(Bash completed with no output)' }), readDoc()],
        report: `\`${DOC}\` has ${LINES} lines.`,
      }),
    ],
    texts: ['started', `The subagent is back: \`${FILE}\` has ${LINES} lines, blank ones included.`],
  },
};

