// What a session says it has at hand (`system/init`): a short invented installation.
import { HOME, WORK } from './calls.mjs';

const TOOLS = ['Task', 'Bash', 'Edit', 'Glob', 'Grep', 'Monitor', 'PowerShell', 'Read', 'Skill', 'ToolSearch', 'Write'];
const APPROVAL = 'mcp__permissions__request_approval';
const SKILLS = ['garden-tools:prune', 'garden-tools:graft'];
const AGENTS = ['general-purpose', 'gardener'];
const COMMANDS = ['clear', 'compact', 'context', 'model'];

/** The only names of tools and agents that may stand in a made-up recording. */
export const KNOWN_NAMES = new Set([...TOOLS, ...AGENTS, APPROVAL, 'request_approval', 'Agent', 'advisor']);

/** One server for every state and origin that a recording showed. */
const SERVERS = {
  'needs-auth/plugin': 'plugin:garden-tools:seedbank',
  'failed/plugin': 'plugin:garden-tools:rain-gauge',
  'pending/plugin': 'plugin:garden-tools:shed-door',
  'pending/claudeai': 'claude.ai Almanac',
  'needs-auth/claudeai': 'claude.ai Fruit Market',
  'connected/claudeai': 'claude.ai Moon Calendar',
  'connected/plugin': 'plugin:garden-tools:water-meter',
  'connected/dynamic': 'permissions', // scripts/permission-server.mjs
};

function servers(list) {
  const states = [...new Set(list.map((server) => `${server.status}/${server.source}`))];
  return states.map((state) => {
    if (!SERVERS[state]) throw new Error(`no made-up MCP server for the state ${state}`);
    const [status, source] = state.split('/');
    return { name: SERVERS[state], status, source };
  });
}

const BUILT_IN = { name: 'compost', path: 'builtin', source: 'compost@builtin' };

/** `bare`: only project settings were read, so the user's plugin is not there. */
export function initLists(event, bare) {
  const skills = bare ? [] : SKILLS;
  const asks = event.mcp_servers.some((server) => server.source === 'dynamic');
  return {
    tools: asks ? [...TOOLS, APPROVAL] : TOOLS,
    mcp_servers: servers(event.mcp_servers),
    slash_commands: [...skills, ...COMMANDS],
    terminal_slash_commands: ['color', 'focus'],
    agents: bare ? AGENTS.slice(0, 1) : AGENTS,
    skills,
    plugins: bare ? [BUILT_IN] : [{
      name: 'garden-tools', path: `${HOME}\\.claude\\plugins\\garden-tools`, source: 'garden-tools@orchard', version: '1.0.0',
    }, BUILT_IN],
    memory_paths: { auto: `${HOME}\\.claude\\projects\\C--work-orchard\\memory\\` },
    cwd: WORK, original_cwd: WORK,
  };
}
