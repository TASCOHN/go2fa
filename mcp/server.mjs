#!/usr/bin/env node
// go2fa MCP server (stdio, newline-delimited JSON-RPC 2.0). No dependencies.
// Secrets are loaded by the user, by label:
//   env  GO2FA_SECRET_<LABEL>   (label upper-cased, other characters -> "_"; value: Base32 or one otpauth:// link)
//   file GO2FA_FILE             (path to a JSON object { "label": "<secret or otpauth link>" })
// Tools: totp_code(label) (also Steam Guard labels), hotp_code(label, counter), totp_check(label, code). The server keeps no counter: the caller sends it. A secret is never returned and never accepted as a tool argument.
import { readFileSync } from 'node:fs';
import * as C from '../src/core.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const norm = (s) => String(s).trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');

function loadSecrets() {
  const m = new Map();
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith('GO2FA_SECRET_') && v) m.set(norm(k.slice(13)), v);
  const f = process.env.GO2FA_FILE;
  if (f) {
    try {
      const j = JSON.parse(readFileSync(f, 'utf8'));
      for (const [k, v] of Object.entries(j)) if (typeof v === 'string' && v) m.set(norm(k), v);
    } catch { /* unreadable file: no labels from it; never echo contents */ }
  }
  return m;
}

const looksLikeSecret = (s) => /^[A-Za-z2-7 =-]{16,}$/.test(String(s)) || /^otpauth(-migration)?:/i.test(String(s));
const text = (s, isError = false) => ({ content: [{ type: 'text', text: s }], ...(isError ? { isError: true } : {}) });

async function resolveLabel(label) {
  if (typeof label !== 'string' || !label.trim()) return { err: 'label is required (the name you gave the account, not the secret).' };
  const secrets = loadSecrets();
  const raw = secrets.get(norm(label));
  if (!raw) {
    if (looksLikeSecret(label)) return { err: 'That looks like a secret. Pass a label (an account name you configured), never a secret.' };
    return { err: 'Unknown label. Labels are set by the user via GO2FA_SECRET_<LABEL> or GO2FA_FILE.' };
  }
  try { return { parsed: C.parseInput(raw) }; } catch { return { err: 'The secret configured for this label is not valid.' }; }
}

const TOOLS = [
  {
    name: 'totp_code',
    description: 'Get the current 2FA (TOTP, or Steam Guard) code for an account the user configured, by label. Only for the user\'s own accounts. Returns the code and seconds left. Never returns a secret.',
    inputSchema: { type: 'object', properties: { label: { type: 'string', description: 'Account label configured by the user' } }, required: ['label'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'hotp_code',
    description: 'Get the counter-based (HOTP) code for a label whose secret is an otpauth://hotp link, for the counter you pass. The server never stores or advances a counter. Never returns a secret.',
    inputSchema: { type: 'object', properties: { label: { type: 'string' }, counter: { type: 'integer', minimum: 0, description: 'The counter value to use' } }, required: ['label', 'counter'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'totp_check',
    description: 'Check which 30-second window a code the user typed belongs to (+-3 windows), to diagnose clock drift. Never returns a secret.',
    inputSchema: { type: 'object', properties: { label: { type: 'string' }, code: { type: 'string', description: '6 to 8 digits' } }, required: ['label', 'code'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

async function callTool(name, a = {}) {
  if (name !== 'totp_code' && name !== 'totp_check' && name !== 'hotp_code') return null;
  const r = await resolveLabel(a.label);
  if (r.err) return text(r.err, true);
  const p = r.parsed, t = Date.now();
  if (name === 'hotp_code') {
    if (p.kind !== 'hotp') return text('This label is not counter-based. Use totp_code.', true);
    if (!Number.isSafeInteger(a.counter) || a.counter < 0) return text('counter must be a whole number, 0 or more.', true);
    return text(`${await C.hotpCode(p.secret, a.counter, { digits: p.digits, algo: p.algo })} (counter ${a.counter})`);
  }
  if (p.kind === 'hotp') return text('This label is counter-based. Use hotp_code with a counter. Time checks do not apply.', true);
  if (name === 'totp_code') {
    const c = await C.code(p.secret, { t, period: p.period, digits: p.digits, algo: p.algo, kind: p.kind });
    const left = Math.ceil(p.period - ((t / 1000) % p.period));
    return text(`${c} (valid for about ${left} s)`);
  }
  try {
    const m = await C.match(p.secret, a.code, { t, period: p.period, algo: p.algo, kind: p.kind });
    if (!m) return text('No match within +-3 windows: wrong secret or algorithm, or the clock is more than 90 s off.');
    return text(m.offset === 0 ? 'The code is the current one.' : `The code belongs to ${m.offset > 0 ? '+' : ''}${m.offset} window(s) (${m.seconds > 0 ? '+' : ''}${m.seconds} s): that device clock is ${m.offset < 0 ? 'behind' : 'ahead'} by about ${Math.abs(m.seconds)} s.`);
  } catch { return text('A code is 6 to 8 digits (Steam: 5 characters).', true); }
}

const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
async function handle(msg) {
  const { id, method, params } = msg;
  const isNote = id === undefined;
  try {
    if (method === 'initialize') {
      return send({ jsonrpc: '2.0', id, result: { protocolVersion: (params && params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'go2fa', version: pkg.version } } });
    }
    if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    if (method === 'tools/call') {
      const res = await callTool(params && params.name, params && params.arguments);
      if (!res) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Unknown tool' } });
      return send({ jsonrpc: '2.0', id, result: res });
    }
    if (!isNote) send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
  } catch {
    if (!isNote) send({ jsonrpc: '2.0', id, error: { code: -32603, message: 'Internal error' } });
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let msg; try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
    handle(msg);
  }
});
