// go2fa migrate: read Google Authenticator "otpauth-migration://offline?data=..." exports, merge multi-part exports,
// and write the accounts out as otpauth:// lists or Aegis / Bitwarden / 2FAS JSON. Hand-written protobuf, no dependencies.
// Nothing here stores or sends a secret. An account is { secret: Uint8Array, name, issuer, kind: 'totp'|'hotp', algo, digits, period, counter }.
import { Go2faError, base32Encode } from './core.js';

const ALGOS = { 0: 'SHA1', 1: 'SHA1', 2: 'SHA256', 3: 'SHA512' }; // 4 = MD5: not supported
const MAX_DATA = 1 << 16; // 64 KiB of payload is far more than any real export (a part holds ~10 accounts)
const bad = (detail) => new Go2faError('BAD_MIGRATION', detail);

// ---- protobuf (varint, length-delimited; fixed32/64 are skipped)
function reader(buf) {
  let i = 0;
  const varint = () => {
    let r = 0n, shift = 0n;
    for (let n = 0; n < 10; n++) {
      if (i >= buf.length) throw bad('truncated');
      const b = buf[i++];
      r |= BigInt(b & 0x7f) << shift;
      if (!(b & 0x80)) return r;
      shift += 7n;
    }
    throw bad('varint');
  };
  const fields = () => {
    const out = [];
    while (i < buf.length) {
      const tag = Number(varint()), no = tag >>> 3, wt = tag & 7;
      if (!no) throw bad('field');
      if (wt === 0) out.push({ no, v: varint() });
      else if (wt === 2) {
        const n = Number(varint());
        if (i + n > buf.length) throw bad('truncated');
        out.push({ no, b: buf.subarray(i, i + n) }); i += n;
      } else if (wt === 1) { if (i + 8 > buf.length) throw bad('truncated'); i += 8; }
      else if (wt === 5) { if (i + 4 > buf.length) throw bad('truncated'); i += 4; }
      else throw bad('wiretype');
    }
    return out;
  };
  return { fields };
}
const num = (v) => Number(BigInt.asIntN(64, v)); // int32 negatives arrive as 10-byte varints
const utf8 = (b) => new TextDecoder('utf-8').decode(b);

function parseAccount(buf) {
  const a = { secret: null, name: '', issuer: '', algoEnum: 0, digitsEnum: 0, typeEnum: 0, counter: 0 };
  for (const f of reader(buf).fields()) {
    if (f.no === 1 && f.b) a.secret = new Uint8Array(f.b);
    else if (f.no === 2 && f.b) a.name = utf8(f.b);
    else if (f.no === 3 && f.b) a.issuer = utf8(f.b);
    else if (f.no === 4 && f.v !== undefined) a.algoEnum = num(f.v);
    else if (f.no === 5 && f.v !== undefined) a.digitsEnum = num(f.v);
    else if (f.no === 6 && f.v !== undefined) a.typeEnum = num(f.v);
    else if (f.no === 7 && f.v !== undefined) a.counter = Number(f.v);
  }
  if (!a.secret || !a.secret.length) throw bad('secret');
  if (a.algoEnum === 4) throw new Go2faError('BAD_ALGO', 'MD5');
  const algo = ALGOS[a.algoEnum];
  if (!algo) throw bad('algorithm');
  const digits = a.digitsEnum === 2 ? 8 : 6;
  if (a.typeEnum === 1 && !Number.isSafeInteger(a.counter)) throw bad('counter');
  return { secret: a.secret, name: a.name, issuer: a.issuer, kind: a.typeEnum === 1 ? 'hotp' : 'totp', algo, digits, period: 30, counter: a.typeEnum === 1 ? a.counter : 0 };
}

// "Issuer:account" in the name with the same issuer field: show the account only.
function tidy(a) {
  if (a.issuer && a.name.toLowerCase().startsWith(a.issuer.toLowerCase() + ':')) a.name = a.name.slice(a.issuer.length + 1).trim();
  else if (!a.issuer && a.name.includes(':')) { const k = a.name.indexOf(':'); a.issuer = a.name.slice(0, k).trim(); a.name = a.name.slice(k + 1).trim(); }
  return a;
}

function b64bytes(s) {
  const t = String(s).replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/').replace(/[\r\n\t]/g, '').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(t) || t.length % 4 === 1) throw bad('base64');
  let bin;
  try { bin = atob(t + '==='.slice((t.length + 3) % 4)); } catch { throw bad('base64'); }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// parseMigration(uri) -> { accounts, version, batchSize, batchIndex, batchId }
export function parseMigration(uri) {
  const raw = String(uri).trim();
  if (!/^otpauth-migration:\/\//i.test(raw)) throw bad('scheme');
  if (/[\r\n]/.test(raw)) throw new Go2faError('MULTILINE');
  let data;
  try { data = new URL(raw).searchParams.get('data'); } catch { throw bad('url'); }
  if (!data) throw bad('data');
  if (data.length > MAX_DATA * 2) throw bad('size');
  const bytes = b64bytes(data);
  if (bytes.length > MAX_DATA) throw bad('size');
  const out = { accounts: [], version: 1, batchSize: 1, batchIndex: 0, batchId: 0 };
  for (const f of reader(bytes).fields()) {
    if (f.no === 1 && f.b) out.accounts.push(tidy(parseAccount(f.b)));
    else if (f.no === 2 && f.v !== undefined) out.version = num(f.v);
    else if (f.no === 3 && f.v !== undefined) out.batchSize = Math.max(1, num(f.v));
    else if (f.no === 4 && f.v !== undefined) out.batchIndex = Math.max(0, num(f.v));
    else if (f.no === 5 && f.v !== undefined) out.batchId = num(f.v);
  }
  if (!out.accounts.length) throw bad('empty');
  if (out.batchIndex >= out.batchSize) throw bad('batch');
  return out;
}

// ---- merging multi-part exports (parts may arrive in any order, twice, or from the wrong export)
export const newBatch = () => ({ id: null, size: 0, parts: new Map() });
export function addPart(batch, part) {
  if (batch.id !== null && (batch.id !== part.batchId || batch.size !== part.batchSize)) throw new Go2faError('OTHER_BATCH');
  batch.id = part.batchId; batch.size = part.batchSize;
  const fresh = !batch.parts.has(part.batchIndex);
  batch.parts.set(part.batchIndex, part.accounts);
  return fresh;
}
export function missing(batch) {
  const out = [];
  for (let i = 0; i < batch.size; i++) if (!batch.parts.has(i)) out.push(i + 1); // 1-based for people
  return out;
}
const keyOf = (a) => [a.kind, base32Encode(a.secret), a.issuer, a.name, a.algo, a.digits].join('\u0001');
export function accountsOf(batch) {
  const seen = new Set(), out = [];
  for (const i of [...batch.parts.keys()].sort((a, b) => a - b)) {
    for (const a of batch.parts.get(i)) { const k = keyOf(a); if (!seen.has(k)) { seen.add(k); out.push(a); } }
  }
  return out;
}

// ---- building a payload (tests, and "move to another Google Authenticator")
function varint(n) { let v = BigInt(n), o = []; if (v < 0n) v = BigInt.asUintN(64, v); do { let b = Number(v & 0x7fn); v >>= 7n; if (v) b |= 0x80; o.push(b); } while (v); return o; }
const tag = (no, wt) => varint((no << 3) | wt);
const lenField = (no, bytes) => [...tag(no, 2), ...varint(bytes.length), ...bytes];
const strField = (no, s) => lenField(no, new TextEncoder().encode(s));
const b64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
export function buildMigration(accounts, { batchSize = 1, batchIndex = 0, batchId = 1, version = 1 } = {}) {
  const body = [];
  for (const a of accounts) {
    const inner = [...lenField(1, a.secret), ...strField(2, a.issuer ? `${a.issuer}:${a.name}` : a.name), ...strField(3, a.issuer || ''),
      ...tag(4, 0), ...varint({ SHA1: 1, SHA256: 2, SHA512: 3 }[a.algo] || 1), ...tag(5, 0), ...varint(a.digits === 8 ? 2 : 1),
      ...tag(6, 0), ...varint(a.kind === 'hotp' ? 1 : 2)];
    if (a.kind === 'hotp') inner.push(...tag(7, 0), ...varint(a.counter || 0));
    body.push(...lenField(1, inner));
  }
  body.push(...tag(2, 0), ...varint(version), ...tag(3, 0), ...varint(batchSize), ...tag(4, 0), ...varint(batchIndex), ...tag(5, 0), ...varint(batchId));
  return 'otpauth-migration://offline?data=' + encodeURIComponent(b64(Uint8Array.from(body)));
}

// ---- export formats (all built in memory; the page offers them as downloads)
export function otpauthUri(a) {
  const label = encodeURIComponent(a.issuer ? `${a.issuer}:${a.name}` : a.name || 'account');
  const q = [`secret=${base32Encode(a.secret)}`];
  if (a.issuer) q.push(`issuer=${encodeURIComponent(a.issuer)}`);
  if (a.algo !== 'SHA1') q.push(`algorithm=${a.algo}`);
  if (a.digits !== 6) q.push(`digits=${a.digits}`);
  if (a.kind === 'hotp') q.push(`counter=${a.counter || 0}`); else if (a.period !== 30) q.push(`period=${a.period}`);
  return `otpauth://${a.kind}/${label}?${q.join('&')}`;
}
export const toOtpauthList = (accts) => accts.map(otpauthUri).join('\n') + '\n';
export const toEnte = toOtpauthList; // Ente Auth imports a plain text file of otpauth:// lines

const uuid = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : '00000000-0000-4000-8000-000000000000');

export function toAegis(accts, { newId = uuid } = {}) {
  return JSON.stringify({
    version: 1, header: { slots: null, params: null },
    db: {
      version: 2,
      entries: accts.map((a) => ({
        type: a.kind, uuid: newId(), name: a.name, issuer: a.issuer, note: '', favorite: false, icon: null,
        info: a.kind === 'hotp'
          ? { secret: base32Encode(a.secret), algo: a.algo, digits: a.digits, counter: a.counter || 0 }
          : { secret: base32Encode(a.secret), algo: a.algo, digits: a.digits, period: a.period },
      })),
      groups: [],
    },
  }, null, 2) + '\n';
}

export function toBitwarden(accts, { newId = uuid, now = new Date() } = {}) {
  const ts = new Date(now).toISOString();
  return JSON.stringify({
    encrypted: false, folders: [],
    items: accts.map((a) => ({
      id: newId(), organizationId: null, folderId: null, type: 1, reprompt: 0, name: a.issuer || a.name || 'account', notes: null, favorite: false,
      fields: [],
      login: { uris: [], fido2Credentials: [], username: a.name || null, password: null, totp: otpauthUri(a) },
      collectionIds: null, passwordHistory: [], creationDate: ts, revisionDate: ts, deletedDate: null,
    })),
  }, null, 2) + '\n';
}

export function to2fas(accts, { now = Date.now() } = {}) {
  return JSON.stringify({
    services: accts.map((a, i) => ({
      name: a.issuer || a.name || 'account', secret: base32Encode(a.secret), updatedAt: now,
      otp: { account: a.name, issuer: a.issuer, digits: a.digits, period: a.period, algorithm: a.algo, counter: a.kind === 'hotp' ? a.counter || 0 : 0, tokenType: a.kind.toUpperCase(), source: 'Manual' },
      order: { position: i },
    })),
    groups: [], updatedAt: now, schemaVersion: 4, appVersion: '5.0.0',
  }, null, 2) + '\n';
}

export const FORMATS = { otpauth: toOtpauthList, aegis: toAegis, bitwarden: toBitwarden, '2fas': to2fas, ente: toEnte };
