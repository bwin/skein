// The invented workspace, and one builder per kind of tool call.
import { numbered } from './harvest.mjs';

export const WORK = 'C:\\work\\orchard';
export const WORK_URL = 'C:/work/orchard';
export const REPO = 'C:\\work\\skein';
export const HOME = 'C:\\Users\\dev';

export const bash = (command, description, { result, ...input } = {}) =>
  ({ input: { command, description, ...input }, result });
export const powershell = bash;
export const monitor = (command, description, { result, ...input } = {}) =>
  ({ input: { command, description, ...input }, result });

export const readFile = (file, text) =>
  ({ input: { file_path: `${WORK}\\${file}` }, result: numbered(text), text });
export const writeFile = (file, content) => ({
  input: { file_path: `${WORK}\\${file}`, content },
  result: `File created successfully at: ${WORK}\\${file} (file state is current in your context — no need to Read it back)`,
});
export const glob = (pattern, path) =>
  ({ input: { pattern, ...(path ? { path } : {}) }, result: pattern, files: [pattern] });

/** A call of the Agent tool: `tools` are the agent's own calls, `report` its answer. */
export const agent = ({ description, prompt, background = false, ...rest }) => ({
  input: { description, prompt, run_in_background: background, subagent_type: 'general-purpose' },
  ...rest,
});
