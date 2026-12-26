// Invented token counts, costs and account data. A session's numbers hang together:
// a result sums its messages, a cost follows from the tokens, an agent's report,
// notification and progress count the same context.

import { known } from './strict.mjs';

const PRICE = { input: 5, write5m: 6.25, write1h: 10, read: 0.5, output: 25 }; // per million, made up
const LIMIT_RESET = Date.parse('2026-03-06T10:00:00.000Z') / 1000;
const STARTED = 8; // output tokens reported when a message begins

export const roundMs = (ms) => (ms === 0 ? 0 : Math.max(50, Math.round(ms / 50) * 50));

const thinking = (yes) => (yes ? 40 : 0);

/** One request of the main thread (`cold`: nothing read from the cache, `idle`: nothing written to it): the prompt grows by 900 tokens a message. */
export const rootMessage = (index, { cold, idle, thinks }) => {
  const prompt = 38000 + 900 * index;
  const write = idle ? 0 : cold ? prompt - 3 : index === 0 ? 16000 : 900;
  return { input: 3, write, read: prompt - 3 - write, output: 60 + 40 * index + thinking(thinks), thinks: thinking(thinks) };
};
/** One request of an agent: the prompt grows by 600 tokens a tool call. */
export const agentMessage = (calls, { cold, idle, thinks, last }) => {
  const prompt = 26000 + 600 * calls;
  const write = idle ? 0 : cold ? prompt - 3 : 600;
  return { input: 3, write, read: prompt - 3 - write, output: last ? 400 : 60, thinks: thinking(thinks) };
};
export const progressTokens = (calls) => 26000 + 600 * (calls - 1) + 60;
export const agentTokens = (calls) => 26000 + 600 * calls + 400;

export const begun = (message) => ({ ...message, output: STARTED });
export const sum = (messages) => messages.reduce(
  (a, m) => ({ input: a.input + m.input, write: a.write + m.write, read: a.read + m.read, output: a.output + m.output, thinks: a.thinks + m.thinks }),
  { input: 0, write: 0, read: 0, output: 0, thinks: 0 },
);

const USAGE = {
  kept: 'type model service_tier inference_geo speed',
  made: `input_tokens cache_creation_input_tokens cache_read_input_tokens output_tokens output_tokens_details cache_creation
    server_tool_use iterations`,
  empty: 'fallback_credit',
};

/**
 * Puts one set of numbers into a usage object of the CLI; its fields and zeros stay.
 * `iteration(i)` gives the numbers of its iterations, where it has any.
 */
export function fillUsage(usage, numbers, iteration) {
  known(usage, 'a usage', USAGE);
  known(usage.output_tokens_details ?? {}, 'output_tokens_details', { made: 'thinking_tokens' });
  known(usage.cache_creation ?? {}, 'cache_creation', { made: 'ephemeral_5m_input_tokens ephemeral_1h_input_tokens' });
  known(usage.server_tool_use ?? {}, 'server_tool_use', { kept: 'web_search_requests web_fetch_requests' });
  const out = structuredClone(usage);
  if (out.iterations) {
    if (!iteration) throw new Error('iterations in a usage that has no numbers for them');
    out.iterations = usage.iterations.map((item, i) => fillUsage(item, iteration(i)));
  }
  const set = (key, value) => { if (key in out) out[key] = value; };
  set('input_tokens', numbers.input);
  set('cache_creation_input_tokens', numbers.write);
  set('cache_read_input_tokens', numbers.read);
  set('output_tokens', numbers.output);
  if (out.output_tokens_details) out.output_tokens_details.thinking_tokens = numbers.thinks;
  for (const key of Object.keys(out.cache_creation ?? {})) if (out.cache_creation[key]) out.cache_creation[key] = numbers.write;
  return out;
}

/** The usage of a finished agent; with an advisor in between it has three iterations. */
export function agentUsage(usage, calls, thinks) {
  const last = agentMessage(calls, { thinks, last: true });
  const before = { ...agentMessage(calls, {}), output: 150 };
  const advisor = { input: 46000, write: 0, read: 0, output: 2700, thinks: 0 };
  const parts = usage.iterations.length === 1 ? [last] : [before, advisor, last];
  if (parts.length !== usage.iterations.length) throw new Error('an agent usage with a new number of iterations');
  const own = parts.filter((part) => part !== advisor);
  return fillUsage(usage, sum(own), (i) => parts[i]);
}

const costOf = (main, agents) => {
  const all = sum([main, agents]);
  const micro = all.input * PRICE.input + main.write * PRICE.write1h + agents.write * PRICE.write5m +
    all.read * PRICE.read + all.output * PRICE.output;
  return Math.round(micro / 100) / 10000;
};

/** One `modelUsage` entry over the main thread's and the agents' messages. */
export function modelUsage(entry, mainMessages, agentMessages) {
  known(entry, 'a modelUsage entry', {
    kept: 'webSearchRequests contextWindow maxOutputTokens canonicalModel provider costBasis',
    made: `inputTokens outputTokens thinkingTokens cacheReadInputTokens cacheCreationInputTokens
      cacheCreationEphemeral1hInputTokens cacheCreationEphemeral5mInputTokens costUSD`,
  });
  const main = sum(mainMessages);
  const agents = sum(agentMessages);
  const all = sum([main, agents]);
  return {
    ...entry,
    inputTokens: all.input, outputTokens: all.output, thinkingTokens: all.thinks,
    cacheReadInputTokens: all.read, cacheCreationInputTokens: all.write,
    cacheCreationEphemeral1hInputTokens: main.write, cacheCreationEphemeral5mInputTokens: agents.write,
    costUSD: costOf(main, agents),
  };
}

/** A plain weekly limit, far from used up. */
export function rateLimit(info) {
  known(info, 'rate_limit_info', {
    kept: 'rateLimitType', made: 'status resetsAt overageStatus overageDisabledReason isUsingOverage unifiedWindows',
  });
  known(info.unifiedWindows, 'unifiedWindows', { made: 'seven_day seven_day_overage_included' });
  return {
    ...info,
    status: 'allowed', resetsAt: LIMIT_RESET, overageStatus: 'rejected', overageDisabledReason: 'overage_not_provisioned', isUsingOverage: false,
    unifiedWindows: Object.fromEntries(Object.entries(info.unifiedWindows).map(([name, window], i) => [name, {
      ...known(window, `the window ${name}`, { made: 'utilization resetsAt status' }),
      utilization: 0.2 + 0.05 * i, resetsAt: LIMIT_RESET, status: 'allowed',
    }])),
  };
}
