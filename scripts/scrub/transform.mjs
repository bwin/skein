// Rewrites the messages of one recorded session: fields.mjs decides a field by its name,
// this file, results.mjs and system.mjs fill the fields that depend on the story.
import { HOME } from './calls.mjs';
import { createWalk } from './fields.mjs';
import { createIds } from './ids.mjs';
import { agentMessage, begun, fillUsage, modelUsage, rootMessage, sum } from './numbers.mjs';
import { createResults } from './results.mjs';
import { pick, readSession } from './session.mjs';
import { createSidecars } from './sidecars.mjs';
import { known, located } from './strict.mjs';
import { createSystem } from './system.mjs';

export function createScrub(name, story, stories, events, meta) {
  const ids = createIds(
    { own: story.n, session: story.resumes ? stories[story.resumes].n : story.n },
    meta.sessionId ?? meta.resume,
  );
  const session = readSession(name, events, story);
  const shift = Date.parse(story.start) - Date.parse(meta.startedAt);
  const { walk, fields, iso } = createWalk(ids, shift);
  const toolOf = (id) => {
    const tool = session.tools.get(id);
    if (!tool) throw new Error('a tool id without a call');
    return tool;
  };
  const taskFile = (id) => `${HOME}\\AppData\\Local\\Temp\\claude\\0000000000000001\\${ids.uuid(meta.sessionId ?? meta.resume)}\\tasks\\${ids.task(id)}.output`;
  // A resumed session counts on from what it had used before.
  const before = story.resumes ? [['earlier 1', 0], ['earlier 2', 1]] : [];
  const seen = {
    root: new Map(before.map(([id, i]) => [id, rootMessage(i, {})])),
    agents: new Map(before.map(([id, i]) => [id, agentMessage(i, { thinks: true, last: i === 1 })])),
    rootBefore: before.length, agentsBefore: before.length,
  };

  const { resultText, toolResult, progress, notice } = createResults({ ids, session, seen, toolOf, taskFile, walk, fields });

  const system = createSystem({ story, session, toolOf, taskFile, fields, progress, notice });

  const numbersOf = (id) => {
    const at = session.messages.get(id);
    return at.branch ? agentMessage(at.index, at) : rootMessage(at.index, at);
  };
  function message(value, { stream = false } = {}) {
    const at = session.messages.get(value.id);
    seen[at.branch ? 'agents' : 'root'].set(value.id, numbersOf(value.id));
    return {
      ...fields({ ...value, id: null, usage: null, content: null }),
      id: ids.id('message', value.id),
      usage: fillUsage(value.usage, begun(numbersOf(value.id))),
      content: stream ? [] : value.content.map((block) => answerBlock(block, value.id, at)),
    };
  }
  function answerBlock(block, id, at) {
    const rest = fields({ ...block, id: null, tool_use_id: null, input: null, text: null, thinking: null, signature: null, content: null });
    const out = Object.fromEntries(Object.keys(block).map((key) => [key, rest[key]]));
    if (block.id) out.id = ids.tool(block.id);
    if (block.tool_use_id) out.tool_use_id = ids.tool(block.tool_use_id);
    if (block.input) out.input = block.type === 'tool_use' ? pick(block.input, toolOf(block.id).input, block.name) : {};
    if (block.text !== undefined) out.text = session.texts.get(id);
    if (block.thinking !== undefined) out.thinking = block.thinking && toolOf(at.branch).thinking;
    if (block.signature !== undefined) out.signature = ids.opaque(block.signature);
    if (block.content) out.content = { ...known(block.content, 'an encrypted block', { kept: 'type', made: 'encrypted_content' }), encrypted_content: ids.opaque(block.content.encrypted_content) };
    return out;
  }

  function wholeResult(event) {
    const root = [...seen.root.values()];
    const agents = [...seen.agents.values()];
    const turn = root.slice(seen.rootBefore);
    const newAgents = agents.slice(seen.agentsBefore);
    const all = (entry) => modelUsage(entry, root, agents);
    const each = (usage, fill) => Object.fromEntries(Object.entries(usage).map(([model, entry]) => [model, fill(entry)]));
    seen.rootBefore = root.length;
    seen.agentsBefore = agents.length;
    const models = each(event.modelUsage, all);
    return {
      result: [...session.texts].filter(([id]) => seen.root.has(id)).at(-1)[1],
      usage: fillUsage(event.usage, sum(turn), () => turn.at(-1)),
      modelUsage: models,
      model_usage_since_last_result: each(event.model_usage_since_last_result, (entry) => modelUsage(entry, turn, newAgents)),
      total_cost_usd: Object.values(models)[0].costUSD,
      permission_denials: event.permission_denials.map((denial) => ({
        ...known(denial, 'a permission denial', { kept: 'tool_name', made: 'tool_use_id tool_input' }),
        tool_use_id: ids.tool(denial.tool_use_id), tool_input: pick(denial.tool_input, toolOf(denial.tool_use_id).input, denial.tool_name),
      })),
      credential_expires_at: new Date(Date.parse(story.start) + 8 * 3600_000).toISOString(),
    };
  }

  const userBlock = (block, event, agent) => (block.type === 'text'
    ? { ...known(block, 'a text block', { kept: 'type', made: 'text' }), text: agent.input.prompt }
    : {
      ...known(block, 'a tool result', { kept: 'type is_error', made: 'tool_use_id content' }),
      tool_use_id: ids.tool(block.tool_use_id), content: resultText(block, event),
    });

  /** The fields of one event that depend on the story, by message type. */
  function special(event, at) {
    const made = {};
    const agent = event.parent_tool_use_id && session.tools.get(event.parent_tool_use_id);
    if (event.task_description) made.task_description = agent.input.description;
    if (event.type === 'assistant') {
      made.message = message(event.message);
      if (event.wire_tool_inputs) {
        made.wire_tool_inputs = Object.fromEntries(Object.entries(event.wire_tool_inputs)
          .map(([id, input]) => [ids.tool(id), pick(input, session.wireOf(toolOf(id)), 'wire input')]));
      }
      if (event.wire_ingest_context) {
        made.wire_ingest_context = Object.fromEntries(Object.entries(event.wire_ingest_context)
          .map(([id, context]) => [ids.tool(id), { ...known(context, 'wire_ingest_context', { made: 'cwd' }), cwd: '/c/work/orchard' }]));
      }
    }
    if (event.type === 'user') {
      made.message = {
        ...known(event.message, 'a user message', { kept: 'role', made: 'content' }),
        content: event.message.content.map((block) => userBlock(block, event, agent)),
      };
      if (event.tool_use_result !== undefined) made.tool_use_result = toolResult(event.tool_use_result, event.message.content[0].tool_use_id);
    }
    if (event.type === 'stream_event') made.event = streamed(event, at);
    if (event.type === 'result') Object.assign(made, wholeResult(event));
    if (event.type === 'system') Object.assign(made, system(event));
    return made;
  }
  function streamed({ event, api_message_id: id }, at) {
    if (event.type === 'message_start') return { ...fields({ ...event, message: null }), message: message(event.message, { stream: true }) };
    if (event.type === 'message_delta') {
      return {
        ...fields({ ...event, delta: null, usage: null }),
        delta: fields(event.delta), usage: fillUsage(event.usage, numbersOf(id), () => numbersOf(id)),
      };
    }
    if (event.type === 'content_block_start') {
      const { input, ...block } = event.content_block;
      const made = fields(block);
      return { ...fields({ ...event, content_block: null }), content_block: Object.fromEntries(Object.keys(event.content_block).map((key) => [key, key === 'input' ? {} : made[key]])) };
    }
    if (event.type !== 'content_block_delta') return fields(event);
    const delta = known(event.delta, 'a delta', { kept: 'type', made: 'text partial_json signature thinking estimated_tokens' });
    const out = { ...delta };
    for (const key of ['text', 'partial_json']) if (delta[key] !== undefined) out[key] = session.pieces.get(at);
    if (delta.signature) out.signature = ids.opaque(delta.signature);
    if (delta.estimated_tokens) out.estimated_tokens = 100;
    if (delta.thinking) throw new Error('streamed thinking has no made-up text');
    return { ...fields({ ...event, delta: null }), delta: out };
  }
  const event = (value, at) => located(`${name}.jsonl`, at, () => {
    const made = special(value, at);
    return Object.fromEntries(Object.entries(value).map(([key, field]) => [key, key in made ? made[key] : walk(field, key)]));
  });
  return { event, ...createSidecars({ name, story, meta, ids, session, toolOf, walk, fields, iso, count: events.length }) };
}
