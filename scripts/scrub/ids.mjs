// Invented ids, counted up per session in the order they first appear. A second run
// meets them in the same order and gives the same ids again.
const pad = (value, width) => String(value).padStart(width, '0');

export const sessionId = (n) => `f0e1d2c3-0000-4000-8000-${pad(n, 3)}000000000`;

const SHAPES = {
  uuid: (n, i) => `f0e1d2c3-0000-4000-8000-${pad(n, 3)}${pad(i, 9)}`,
  message: (n, i) => `msg_01${pad(n, 2)}${pad(i, 3)}OrchardMadeUp0000`,
  request: (n, i) => `req_01${pad(n, 2)}${pad(i, 3)}OrchardMadeUp0000`,
  tool: (n, i) => `toolu_01${pad(n, 2)}${pad(i, 2)}OrchardMadeUp00000`,
  serverTool: (n, i) => `srvtoolu_01${pad(n, 2)}${pad(i, 2)}OrchardMadeUp00000`,
  agent: (n, i) => `a${pad(n, 2)}${pad(i, 3)}00000000000`, // the app shows the first seven characters
  shell: (n, i) => `b000${pad(n, 2)}${pad(i, 3)}`,
  run: (n, i) => `0orch${pad(n, 2)}${pad(i, 2)}-0000${pad(n, 2)}${pad(i, 2)}`,
  section: (n, i) => `00000000000${pad(n, 2)}${pad(i, 3)}`,
  pipe: (n, i) => `\\\\.\\pipe\\LOCAL\\cc-msg-${pad(n, 16)}${pad(i, 16)}`,
};

export function createIds(n, realSession) {
  const known = new Map([[`uuid ${realSession}`, sessionId(n.session)]]);
  const counts = {};
  const id = (kind, value) => {
    if (value === null || value === undefined) return value;
    const key = `${kind} ${value}`;
    if (!known.has(key)) known.set(key, SHAPES[kind](n.own, (counts[kind] = (counts[kind] ?? 0) + 1)));
    return known.get(key);
  };
  const tool = (value) => {
    if (value === null || value === undefined) return value;
    const [, base, beat] = /^(.*?)(-heartbeat-\d+)?$/.exec(value);
    return id(base.startsWith('srvtoolu_') ? 'serverTool' : 'tool', base) + (beat ?? '');
  };
  const task = (value) => id(value?.startsWith('b') ? 'shell' : 'agent', value);
  /** An opaque block (signature, encrypted advice): the same length, readable once decoded. */
  const opaque = (value) => {
    if (value === '') return value;
    const key = `opaque ${value}`;
    if (!known.has(key)) {
      const i = (counts.opaque = (counts.opaque ?? 0) + 1);
      const text = `made-up opaque block ${pad(n.own, 2)}-${pad(i, 2)}, no meaning. `;
      known.set(key, Buffer.from(text.repeat(Math.ceil(value.length / text.length))).toString('base64').slice(0, value.length));
    }
    return known.get(key);
  };
  return { id, tool, task, opaque, uuid: (value) => id('uuid', value) };
}
