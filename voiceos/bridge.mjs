#!/usr/bin/env node
// terminal-x26 VoiceOS bridge.
//
// VoiceOS starts this file as a local MCP server (stdio). It forwards every MCP message to the
// terminal-x26 web app's MCP endpoint (Streamable HTTP) and adds your private dashboard link
// code as a header, so "pull up my portfolio" reads your portfolio and switches your open
// dashboard. No dependencies: needs Node.js 18 or newer.
//
// Settings come from VoiceOS (set when you install the plugin):
//   TERMINAL_X26_LINK_CODE  your link code from the dashboard (optional; needed for portfolio)
//   TERMINAL_X26_URL        the web app address (default https://terminal-x26.vercel.app)

import { createInterface } from 'node:readline';

const BASE = (process.env.TERMINAL_X26_URL || 'https://terminal-x26.vercel.app').trim().replace(/\/+$/, '');
const ENDPOINT = `${BASE}/api/mcp`;
const CODE = (process.env.TERMINAL_X26_LINK_CODE || '').trim();

let sessionId = null;
let protocolVersion = null;
const initializeIds = new Set();
const pending = new Set();

const log = (...args) => console.error('[terminal-x26 bridge]', ...args);

function emit(payload) {
  for (const message of Array.isArray(payload) ? payload : [payload]) {
    if (message && initializeIds.has(message.id) && message.result?.protocolVersion) {
      protocolVersion = message.result.protocolVersion;
      initializeIds.delete(message.id);
    }
    process.stdout.write(`${JSON.stringify(message)}\n`);
  }
}

/** Parse a text/event-stream body into JSON-RPC messages. */
function parseSse(text) {
  const out = [];
  for (const event of text.split(/\r?\n\r?\n/)) {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n');
    if (data) out.push(JSON.parse(data));
  }
  return out;
}

async function forward(message) {
  const headers = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (sessionId) headers['mcp-session-id'] = sessionId;
  if (protocolVersion) headers['mcp-protocol-version'] = protocolVersion;
  if (CODE) headers['x-portfolio-code'] = CODE;
  if (message.method === 'initialize' && message.id != null) initializeIds.add(message.id);

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(25_000),
  });
  const sid = res.headers.get('mcp-session-id');
  if (sid) sessionId = sid;
  if (res.status === 202 || res.status === 204) return;

  const text = await res.text();
  const type = res.headers.get('content-type') || '';
  if (type.includes('text/event-stream')) emit(parseSse(text));
  else if (text.trim()) emit(JSON.parse(text));
  if (!res.ok && !text.trim()) throw new Error(`HTTP ${res.status}`);
}

const input = createInterface({ input: process.stdin, crlfDelay: Infinity });

input.on('line', (raw) => {
  const line = raw.replace(/^﻿/, '').trim(); // some shells prepend a byte-order mark
  if (!line) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    log('ignored a line that is not JSON');
    return;
  }
  const job = forward(message)
    .catch((error) => {
      log('request failed:', error.message);
      if (message.id != null) {
        emit({
          jsonrpc: '2.0',
          id: message.id,
          error: { code: -32603, message: `terminal-x26 is unreachable right now (${error.message}).` },
        });
      }
    })
    .finally(() => pending.delete(job));
  pending.add(job);
});

input.on('close', async () => {
  await Promise.allSettled([...pending]);
  process.exit(0);
});

log(`forwarding to ${ENDPOINT}${CODE ? ' with a dashboard link code' : ' (no link code: portfolio disabled)'}`);
