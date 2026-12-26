// Reads the skeleton of one recorded session: which call stands where, which agent it
// belongs to, how many tokens' worth of calls came before a message. Then it lays the
// made-up story over that skeleton.

import { located } from './strict.mjs';

const blocksOf = (event) => (Array.isArray(event.message?.content) ? event.message.content : []);
const wireOf = (tool) => ({ ...tool.input, ...tool.wire });

/** Cuts a text into the number of pieces the recording had; empty pieces stay empty. */
export function cut(text, pieces) {
  const filled = pieces.filter((piece) => piece !== '').length;
  const letters = [...text];
  if (letters.length < filled) throw new Error(`a made-up text of ${letters.length} characters for ${filled} pieces`);
  let done = 0;
  return pieces.map((piece) => {
    if (piece === '') return '';
    const from = Math.floor((done * letters.length) / filled);
    done += 1;
    return letters.slice(from, Math.floor((done * letters.length) / filled)).join('');
  });
}

/** Tool input the way the stream spells it: one line, a space after each colon and comma. */
const spelled = (value) => JSON.stringify(value, null, 1).replace(/\n */g, ' ').replace(/^\{ /, '{').replace(/ \}$/, '}');

/** The fields the recording had, in its order, with the story's values. */
export function pick(recorded, made, where) {
  return Object.fromEntries(Object.keys(recorded).map((key) => {
    if (made[key] === undefined) throw new Error(`${where}: the story has no "${key}"`);
    return [key, made[key]];
  }));
}

export function readSession(name, events, story) {
  const eachEvent = (work) => events.forEach((event, at) => located(`${name}.jsonl`, at, () => work(event, at)));
  const tools = new Map(); // tool id -> its made-up call
  const byBranch = new Map(); // agent's tool id, or null -> ids of its calls
  const tasks = new Map(); // task id -> tool id
  const taskOf = new Map(); // tool id -> task id
  const messages = new Map(); // message id -> what its usage depends on
  const texts = new Map(); // message id -> its text
  const pieces = new Map(); // event index -> the piece of text it carries
  let roots = 0;
  let answers = 0;

  eachEvent((event) => {
    if (event.subtype === 'task_started') {
      tasks.set(event.task_id, event.tool_use_id);
      taskOf.set(event.tool_use_id, event.task_id);
    }
    const branch = event.parent_tool_use_id ?? null;
    const message = event.type === 'assistant' ? event.message : event.event?.type === 'message_start' ? event.event.message : null;
    if (!message) return;
    const calls = byBranch.get(branch) ?? byBranch.set(branch, []).get(branch);
    const known = messages.get(message.id) ?? {
      branch, index: branch ? calls.length : roots++, cold: message.usage.cache_read_input_tokens === 0,
      idle: message.usage.cache_creation_input_tokens === 0, thinks: false, last: true,
    };
    messages.set(message.id, known);
    for (const block of blocksOf(event)) {
      if (block.type === 'thinking') known.thinks = true;
      if (block.type === 'tool_use') {
        const list = branch ? tools.get(branch).tools : story.tools;
        const made = list?.[calls.length];
        if (!made) throw new Error(`the story has no call ${calls.length + 1} (${block.name}) in ${branch ? 'an agent' : 'the main thread'}`);
        tools.set(block.id, { ...made, name: block.name });
        calls.push(block.id);
        known.last = false;
      }
      if (block.type === 'text') {
        const made = branch ? tools.get(branch).report : story.texts[answers++];
        if (made === undefined) throw new Error('the story has too few answers');
        texts.set(message.id, made);
      }
    }
  });

  // The pieces of a streamed block come before the finished block.
  let open = null;
  eachEvent((event, at) => {
    const inner = event.event;
    if (inner?.type === 'message_start') open = { message: inner.message.id };
    if (inner?.type === 'content_block_start') open.block = { ...inner.content_block, at: [], had: [] };
    const piece = inner?.delta?.text ?? inner?.delta?.partial_json;
    if (inner?.type === 'content_block_delta' && piece !== undefined) {
      open.block.at.push(at);
      open.block.had.push(piece);
    }
    if (inner?.type !== 'content_block_stop' || open.block.at.length === 0) return;
    const { type, id, had } = open.block;
    const whole = type === 'tool_use' ? spelled(pick(JSON.parse(had.join('')), wireOf(tools.get(id)), id)) : texts.get(open.message);
    const made = cut(whole, had);
    open.block.at.forEach((index, i) => pieces.set(index, made[i]));
  });

  return { tools, byBranch, tasks, taskOf, messages, texts, pieces, wireOf };
}
