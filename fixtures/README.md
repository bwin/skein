# Captures

Sessions of the Claude CLI in `stream-json` mode, one per file name. The unit test
`app/src/model/captures.test.mjs` builds the app's model from every one of them, and the
mock gallery's replay study plays five.

**What is recorded:** the order, the type and the fields of every line, how agents nest,
which calls were refused, the number of pieces a text is streamed in, the arrival times,
and the fixed texts of the CLI (the frame around an agent's report, the messages of the
permission checks).

**What is made up:** prompts, answers, tool inputs and results, ids, paths, the lists of
tools, plugins, skills and MCP servers, dates, token counts, costs and limits. The sessions
work on `scripts/scrub/HARVEST.md`, the notes of an orchard that does not exist.

| File | Content |
|---|---|
| `<name>.jsonl` | the CLI's output, one message a line |
| `<name>.arrivals.jsonl` | when each line arrived, in ms after the start |
| `<name>.meta.json` | arguments, prompts, duration, exit code |
| `<name>.stderr.log` | the CLI's error output |
| `permission-*.log` | what `scripts/permission-server.mjs` was asked and answered |
| `mcp-permissions*.json` | the MCP configurations that start that server |

`projects/` holds the transcripts of the fixture server (`app/scripts/serve-fixture.mjs`), not captures.

## A new recording

`node scripts/run-captures.mjs <name>` starts a real Claude session, which costs tokens. Its
output holds data of the machine and of the signed-in account, so it is never committed as
it is:

1. Record it. For a new name, add the run to `scripts/run-captures.mjs` and its story
   (prompts, tool calls with results, answers) to `scripts/scrub/stories.mjs`.
2. `node scripts/scrub-capture.mjs <name>` replaces the content in place. It stops, and
   writes nothing, at a session without a story, a call the story does not have, or a field
   it has no rule for. An unknown field stops the script with an error that names the file,
   the line and the key.
3. `node scripts/scrub-capture.mjs --check` says whether every capture is the made-up
   version.
4. Update the expected values in `app/src/model/captures.test.mjs`.
