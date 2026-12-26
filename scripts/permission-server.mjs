#!/usr/bin/env node
// Minimal stdio MCP server exposing one tool: request_approval.
// Claude Code calls it when a tool needs permission (--permission-prompt-tool).
// Every request is logged to fixtures/permission-mcp.log, then allowed.
// Protocol: newline-delimited JSON-RPC 2.0 on stdin/stdout.
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const serverName = 'skein-permissions';
const logPath = path.resolve(process.env.PERMISSION_LOG ?? 'fixtures/permission-mcp.log');
const delayMs = Number(process.env.PERMISSION_DELAY_MS ?? 0);
mkdirSync(path.dirname(logPath), { recursive: true });
const log = (obj) => appendFileSync(logPath, JSON.stringify({ t: Date.now(), ...obj }) + '\n');

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

let callCount = 0;
function decide(args) {
  if (process.env.PERMISSION_DENY_FIRST === '1') {
    callCount += 1;
    if (callCount === 1) {
      return { behavior: 'deny', message: 'user rejected: the first request is always denied' };
    }
    const updatedInput = args?.input ?? args?.tool_input ?? {};
    return { behavior: 'allow', updatedInput };
  }
  const mode = process.env.PERMISSION_DECISION ?? 'allow';
  if (mode === 'deny') {
    return { behavior: 'deny', message: process.env.PERMISSION_MESSAGE ?? 'user rejected: denied by the test server' };
  }
  // Allow, echoing the input unchanged. Field names are the documented ones.
  const updatedInput = args?.input ?? args?.tool_input ?? {};
  return { behavior: 'allow', updatedInput };
}

function handle(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return send({
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: serverName, version: '0.0.1' },
      },
    });
  }
  if (method === 'notifications/initialized' || method === 'initialized') return;
  if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/list') {
    return send({
      jsonrpc: '2.0', id,
      result: {
        tools: [{
          name: 'request_approval',
          description: 'Ask the human whether a tool call may proceed. Returns a JSON decision.',
          inputSchema: {
            type: 'object',
            properties: {
              tool_name: { type: 'string' },
              input: { type: 'object' },
              tool_use_id: { type: 'string' },
            },
            additionalProperties: true,
          },
        }],
      },
    });
  }
  if (method === 'tools/call') {
    const args = params?.arguments ?? {};
    const receivedAt = Date.now();
    if (process.env.PERMISSION_HANG === '1') {
      log({ kind: 'permission_request_hung', params, receivedAt });
      return; // never respond: the caller must decide what a stuck request means
    }
    const decision = decide(args);
    log({ kind: 'permission_request', params, decision, receivedAt });
    setTimeout(() => {
      send({
        jsonrpc: '2.0', id,
        result: { content: [{ type: 'text', text: JSON.stringify(decision) }] },
      });
      log({ kind: 'permission_response', requestId: id, decision, receivedAt, sentAt: Date.now(), waitedMs: Date.now() - receivedAt });
    }, delayMs);
    return;
  }
  if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `unknown method: ${method}` } });
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    try { handle(JSON.parse(line)); } catch (e) { log({ kind: 'parse_error', error: e.message, line }); }
  }
});
process.stdin.on('end', () => process.exit(0));
log({ kind: 'server_start' });
