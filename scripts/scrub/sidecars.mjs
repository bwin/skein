// The files next to a session: the permission server's log, the arrival times, the meta file.
import { REPO, WORK } from './calls.mjs';
import { roundMs } from './numbers.mjs';
import { pick } from './session.mjs';
import { known, located } from './strict.mjs';

export function createSidecars({ name, story, meta, ids, session, toolOf, walk, fields, iso, count }) {
  const request = (params, input, id) => ({
    ...known(params, 'params', { kept: 'name', made: 'arguments _meta' }),
    arguments: {
      ...known(params.arguments, 'arguments', { kept: 'tool_name', made: 'input tool_use_id' }),
      input: input(params.arguments.input), tool_use_id: ids.tool(id),
    },
    _meta: fields(params._meta),
  });
  const answer = (decision, input, tool) => (decision.behavior === 'deny'
    ? { ...known(decision, 'a refusal', { kept: 'behavior', made: 'message' }), message: tool.result }
    : { ...known(decision, 'an approval', { kept: 'behavior', made: 'updatedInput' }), updatedInput: input(decision.updatedInput) });
  /** The log of the permission server: requests by tool id, answers by request number. */
  function log(entries) {
    const asked = new Map();
    return entries.map((entry, line) => located(story.log, line, () => {
      const id = entry.params?.arguments.tool_use_id ?? asked.get(entry.requestId);
      if (entry.params) asked.set(entry.params._meta.progressToken, id);
      const tool = id && toolOf(id);
      const input = (recorded) => pick(recorded, session.wireOf({ input: tool.input }), 'log');
      const { params, decision, ...rest } = entry;
      const made = {
        ...(params ? { params: request(params, input, id) } : {}),
        ...(decision ? { decision: answer(decision, input, tool) } : {}),
      };
      return Object.fromEntries(Object.entries(entry).map(([key, field]) => [key, key in made ? made[key] : walk(rest[key] ?? field, key)]));
    }));
  }
  const arrival = (value, line) => located(`${name}.arrivals.jsonl`, line, () => ({
    ...known(value, 'an arrival', { kept: 'i t type', made: 'parent uuid' }), parent: ids.tool(value.parent), uuid: ids.uuid(value.uuid),
  }));
  const turnText = (turn, i) => (typeof turn === 'string'
    ? story.turns[i]
    : { ...known(turn, `turn ${i + 1}`, { kept: 'afterMs', made: 'text' }), text: story.turns[i] });
  // The meta file is one object over many lines, laid out by JSON.stringify.
  const lineOf = ({ key }) => JSON.stringify(meta, null, 2).split('\n').findIndex((line) => line.trim().startsWith(`"${key}":`));
  const metaFile = (bytes) => located(`${name}.meta.json`, lineOf, () => {
    const id = ids.uuid(meta.sessionId ?? meta.resume);
    known(meta.files, 'files', { made: 'jsonl bytes events' });
    return {
      ...known(meta, 'the meta file', {
        kept: 'name mode extra exitCode killedBy', made: 'cwd sessionId resume argv turns startedAt durationMs files',
      }), cwd: WORK, sessionId: meta.sessionId && id, ...('resume' in meta ? { resume: meta.resume && id } : {}),
      argv: meta.argv.map((arg) => (arg === (meta.sessionId ?? meta.resume) ? id : arg)),
      turns: meta.turns.map(turnText),
      startedAt: iso(meta.startedAt), durationMs: roundMs(meta.durationMs),
      files: { jsonl: `${REPO}\\fixtures\\${name}.jsonl`, bytes, events: count },
    };
  });
  return { arrival, log, metaFile };
}
