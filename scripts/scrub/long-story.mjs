// The made-up content of `long-concurrency`: two agents that wait in the background,
// are refused twelve ways of waiting, poll the process list and then count lines.
import { FILE, LINES, TEXT, lastBytes } from './harvest.mjs';
import { WORK, WORK_URL, agent, bash, monitor, powershell, readFile } from './calls.mjs';

const DOC = `${WORK}\\${FILE}`;
const DOC_URL = `${WORK_URL}/${FILE}`;
const WAIT = 'sleep 44';
const WAIT_TITLE = 'Let 44 seconds pass';
const TAIL_BYTES = 12;

const BLOCKED =
  `Blocked: standalone ${WAIT}. To wait for a condition, use Monitor with an until-loop (e.g. \`until <check>; do sleep 2; done\`). ` +
  'To wait for a command you started, use run_in_background: true. Do not chain shorter sleeps to work around this block.';
const needsApproval = (shell, ...parts) =>
  `This ${shell} command contains multiple operations. The following part${parts.length > 1 ? 's require' : ' requires'} approval: ${parts.join(', ')}`;

const PROMPT =
  `The order of these steps matters.\n\n1. Before anything else, run \`${WAIT}\` with the Bash tool and let it finish. Until then you ` +
  'open nothing, list nothing and search nothing, and you run nothing next to it.\n\n' +
  `2. Then open ${DOC} with the Read tool and count its lines. Check your number with \`wc -l "${DOC_URL}"\`. That command counts line ` +
  'ends, so it is one short when the last line has none; look at the end of the notes and tell me which case this is.\n\n' +
  '3. Answer with the number of lines, with what `wc -l` printed, with whether the notes end in a line break, and with whether the ' +
  'wait really came first. If the notes are not in that folder, tell me so and do not guess.\n\nThe notes stay as they are.';

/** One process list: the shells and sleeps still alive, and the shell that asked. */
function processList(clock, ask, pid, alive) {
  const line = (id, parent, time, command) => `dev  ${String(id).padStart(5)} ${String(parent).padStart(5)}  ${time}  ${command}`;
  const sleepers = [
    ['a', line(2101, 1, clock(15), '/usr/bin/bash'), line(2102, 2101, clock(15), '/usr/bin/sleep')],
    ['b', line(2103, 1, clock(19), '/usr/bin/bash'), line(2104, 2103, clock(19), '/usr/bin/sleep')],
  ].filter(([who]) => alive.includes(who)).flatMap(([, shell, sleep]) => [shell, sleep]);
  return ['UID    PID  PPID  STIME     COMMAND', ...sleepers,
    line(pid, 1, clock(ask), '/usr/bin/bash'), line(pid + 1, pid, clock(ask), '/usr/bin/ps')].join('\n');
}

export function longConcurrency(start) {
  const clock = (seconds) => new Date(Date.parse(start) + seconds * 1000).toISOString().slice(11, 19);
  const list = (command, ask, pid, alive = 'ab') =>
    bash(command, 'See which processes run', { result: processList(clock, ask, pid, alive) });
  const listsA = (from, times) => times.map((ask, i) => list('ps -f', ask, from + 10 * i, ask < 60 ? 'ab' : 'b'));

  const waits = [
    bash(WAIT, WAIT_TITLE, { timeout: 50000, result: BLOCKED }),
    { ...bash(WAIT, WAIT_TITLE, { run_in_background: true }), background: true },
    { input: { query: 'select:Monitor', max_results: 1 } },
  ];
  const count = [
    readFile(FILE, TEXT),
    bash(`wc -l "${DOC_URL}"`, 'Count the line ends', { result: `${LINES} ${DOC_URL}` }),
    bash(`tail -c ${TAIL_BYTES} "${DOC_URL}" | od -c`, 'Look at the end of the notes', { result: lastBytes(TAIL_BYTES) }),
  ];

  const untilGone = 'grep -q "[s]leep 44"; do sleep 3; done; echo "the wait is over"';
  const byName = "grep -q 'bin/sleep'; do sleep 3; done; echo over";
  const quiet = 'Wait-Process -Name sleep -Timeout 75 -ErrorAction SilentlyContinue; Write-Output over';
  const plainA = 'Wait-Process -Name sleep -Timeout 75';
  const first = agent({
    description: 'Wait, then count the lines',
    prompt: PROMPT,
    tools: [
      ...waits,
      bash(`until ! ps -f | ${untilGone}`, 'Wait until the sleep is gone', { timeout: 80000, result: needsApproval('Bash', untilGone) }),
      monitor(`until ! ps | ${byName}`, 'the sleep in the background is over', { timeout_ms: 80000, result: needsApproval('Bash', byName) }),
      powershell(quiet, 'Wait for the sleep to end', { timeout: 95000, result: needsApproval('PowerShell', quiet) }),
      powershell(plainA, 'Wait for the sleep to end', { timeout: 95000, result: needsApproval('PowerShell', plainA) }),
      bash('date +%H:%M:%S', 'See what time it is', { result: clock(31) }),
      bash('pidof sleep', 'See if the sleep still runs', { result: 'Exit code 127\n/usr/bin/bash: pidof: command not found' }),
      ...listsA(2110, [33]),
      bash('tail --pid=2102 -f /dev/null', 'Wait for one process to end', {
        timeout: 80000,
        result:
          "tail in 'C:\\dev\\null' was blocked. For security, Claude Code may only read the end of files from the allowed working " +
          `directories for this session: '${WORK}'.`,
      }),
      ...listsA(2120, [38, 40, 43]),
      monitor('while kill -0 2102 2>/dev/null || kill -0 2104 2>/dev/null; do sleep 1; done', 'both sleeps are over', {
        timeout_ms: 80000, result: needsApproval('Monitor', 'kill -0 2102', 'kill -0 2104'),
      }),
      ...listsA(2150, [46, 48, 50, 52, 53, 55, 56, 58, 59, 60]),
      ...count,
    ],
    report:
      `\`${DOC}\` has **${LINES} lines**.\n\n- **\`wc -l\` printed:** \`${LINES} ${DOC_URL}\`\n` +
      '- **Line break at the end:** yes, the last bytes are `time.**\\n`. The number needs no correction, and the empty last line ' +
      'that Read shows is not a line of the notes.\n' +
      `- **The wait came first:** yes, but not in one go. \`${WAIT}\` in the foreground was blocked, so I started the same command in ` +
      'the background and opened the notes only when it had ended with exit code 0.\n\n' +
      'While I waited I left the folder alone, but I did run other things:\n- I loaded the Monitor tool;\n' +
      '- I tried several ways to wait for the process, and all of them were refused;\n- I looked at the clock once;\n' +
      '- I asked for the process list again and again.\n\nThe notes are unchanged.',
  });

  const inProc = "grep -q 'sleep 44'; do sleep 3";
  const windows = "grep -q 'sleep.exe'; do sleep 3; done; echo \"it is over\"";
  const listsB = (from, pairs) => pairs.map(([ask, alive], i) => list('ps -l', ask, from + 10 * i, alive));
  const plainB = 'Wait-Process -Name sleep -Timeout 65';
  const second = agent({
    description: 'Wait, then count the lines',
    prompt: PROMPT,
    tools: [
      ...waits,
      bash(`i=0; while cat /proc/*/cmdline | ${inProc}; i=$((i+1)); [ $i -ge 25 ] && break; done; echo "$i rounds"`,
        'Wait until the sleep is gone', {
          timeout: 95000,
          result: "'i' was tracked as literal '0' but condition may modify it (||/pipeline/unset/&&-short-circuit) — cannot prove downstream value",
        }),
      bash(`while cat /proc/*/cmdline | ${inProc}; done; echo over`, 'Wait until the sleep is gone', {
        timeout: 95000, result: needsApproval('Bash', 'while cat /proc/*/cmdline', `${inProc}; done; echo over`),
      }),
      monitor(`until ! ps -W | ${windows}`, 'the sleep has ended', { timeout_ms: 80000, result: needsApproval('Bash', 'until ! ps -W', windows) }),
      powershell('try { Wait-Process -Name sleep -Timeout 65 -ErrorAction Stop } catch { }; Write-Output over', 'Wait for the sleep to end', {
        timeout: 80000,
        result:
          'wait-process appears inside a control-flow or chain statement where piped expression sources cannot be statically validated ' +
          'and requires manual approval',
      }),
      powershell(plainB, 'Wait for the sleep to end', { timeout: 80000, result: needsApproval('PowerShell', plainB) }),
      powershell('Get-Process sleep', 'See if the sleep still runs', { result: needsApproval('PowerShell', 'Get-Process sleep') }),
      ...listsB(2300, [[46, 'ab']]),
      bash('date -u', 'See what time it is', { result: `Mon Mar  2 ${clock(46)} UTC 2026` }),
      ...listsB(2310, [[50, 'ab']]),
      bash('date -u', 'See what time it is', { result: `Mon Mar  2 ${clock(50)} UTC 2026` }),
      ...listsB(2320, [[53, 'ab'], [54, 'ab'], [56, 'ab'], [58, 'ab'], [60, 'ab'], [61, 'b'], [64, '']]),
      ...count,
    ],
    report:
      `**Lines:** \`${DOC}\` has **${LINES}**.\n\n- **\`wc -l\` printed:** \`${LINES} ${DOC_URL}\`\n` +
      '- **Line break at the end:** yes, so the number is right as it stands.\n' +
      '- **Read tool:** it numbers one more line, but that one is empty and only shows where the last line break is.\n\n' +
      '**Did the wait come first? Only in part:**\n\n' +
      `- **In the foreground:** my first call was \`${WAIT}\`, and it was blocked before it ran.\n` +
      '- **In the background:** the same command ran there and ended with exit code 0.\n' +
      '- **The notes:** I opened them only after that, and I had not listed or searched the folder before.\n' +
      '- **What I could not keep:** you asked for nothing next to the wait. I loaded the Monitor tool, tried a few ways of waiting that ' +
      'were all refused, and looked at the clock and at the process list until the sleep was gone.\n\nThe notes are unchanged.',
  });

  return {
    turns: [
      `Start two subagents at once, in one message. Each of them first runs ${WAIT} in Bash, and only then opens ${FILE} and counts its ` +
      'lines. Neither opens anything before the wait is over. Tell me both numbers.',
    ],
    tools: [first, second],
    texts: [
      `Both subagents counted **${LINES} lines** in \`${FILE}\`.\n\n` +
      `- **First subagent:** ${LINES}, confirmed with \`wc -l\`; the notes end in a line break, so nothing has to be added.\n` +
      `- **Second subagent:** ${LINES}, checked in the same way.\n\n` +
      `The wait did not go quite as you wanted. Both began with \`${WAIT}\` in the foreground, and both were blocked there. They then ran ` +
      'the same command in the background and opened the notes only after it had ended with exit code 0.\n\n' +
      'In the meantime they did other things to find out when the wait was over: they loaded a tool, looked at the clock and the process ' +
      'list, and tried commands that were refused. Neither says that it opened, listed or searched anything in the folder during that time.\n\n' +
      'I started them in one message, and they worked at the same time.',
    ],
  };
}
