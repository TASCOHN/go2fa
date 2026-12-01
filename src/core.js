// go2fa core: TOTP (RFC 6238) on WebCrypto. No dependencies. Runs in browsers, Node >= 20, Workers.
// Nothing here stores or sends a secret.

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const HASH = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };
const STEAM = '23456789BCDFGHJKMNPQRTVWXY'; // Steam Guard alphabet (26 chars)
const MIN_CHARS = 16; // 80 bits: the smallest secret real services issue

export class Go2faError extends Error {
  constructor(code, detail) {
    super(code);
    this.name = 'Go2faError';
    this.code = code; // EMPTY BAD_CHAR TOO_SHORT PIPE MULTILINE MIGRATION BAD_URI UNSUPPORTED BAD_ALGO BAD_CODE
    this.detail = detail;
  }
}

export function base32Encode(bytes) {
  let bits = 0, val = 0, out = '';
  for (const b of bytes) {
    val = (val << 8) | b; bits += 8;
    while (bits >= 5) { out += ALPHA[(val >>> (bits - 5)) & 31]; bits -= 5; }
    val &= (1 << bits) - 1;
  }
  if (bits) out += ALPHA[(val << (5 - bits)) & 31];
  return out;
}

// Spaces, dashes, lowercase and trailing "=" are tolerated. Anything else outside A-Z2-7 is an error.
export function normalizeBase32(input) {
  return String(input).replace(/[\s-]+/g, '').toUpperCase().replace(/=+$/, '');
}

export function base32Decode(input) {
  const s = normalizeBase32(input);
  if (!s) throw new Go2faError('EMPTY');
  const bad = [...new Set([...s].filter((c) => !ALPHA.includes(c)))];
  if (bad.length) throw new Go2faError('BAD_CHAR', bad.join(' '));
  let bits = 0, val = 0;
  const out = [];
  for (const c of s) {
    val = (val << 5) | ALPHA.indexOf(c); bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; val &= (1 << bits) - 1; }
  }
  return Uint8Array.from(out);
}

// Secret from user text: decode + length check.
export function secretBytes(input) {
  const bytes = base32Decode(input);
  if (normalizeBase32(input).length < MIN_CHARS) throw new Go2faError('TOO_SHORT', normalizeBase32(input).length);
  return bytes;
}

const keyCache = new WeakMap();
async function hmacKey(bytes, algo) {
  const h = HASH[algo];
  if (!h) throw new Go2faError('BAD_ALGO', algo);
  let m = keyCache.get(bytes);
  if (!m) { m = {}; keyCache.set(bytes, m); }
  return (m[algo] ||= crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: h }, false, ['sign']));
}

// HOTP with an 8-byte big-endian counter. BigInt: counters pass 2^32 for far-future timestamps.
async function macOf(bytes, counter, algo) {
  const key = await hmacKey(bytes, algo);
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, BigInt(counter), false);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
}
function cut(mac) {
  const o = mac[mac.length - 1] & 15;
  return ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3]; // 31-bit dynamic truncation
}
async function truncated(bytes, counter, algo) {
  return cut(await macOf(bytes, counter, algo));
}
export async function hotp(bytes, counter, { digits = 6, algo = 'SHA1', kind = 'totp' } = {}) {
  const bin = await truncated(bytes, counter, algo);
  if (kind === 'steam') return steamFormat(bin);
  return String(bin % 10 ** digits).padStart(digits, '0');
}
// Steam Guard: same HOTP-SHA1 truncation, then 5 characters of base 26 from the Steam alphabet.
export function steamFormat(bin) {
  let n = bin, out = '';
  for (let i = 0; i < 5; i++) { out += STEAM[n % 26]; n = Math.floor(n / 26); }
  return out;
}

function toBytes(secret) {
  return typeof secret === 'string' ? secretBytes(secret) : secret;
}

export function stepOf(t, period = 30) {
  return Math.floor(t / (period * 1000));
}

// code(secret, {kind, t (ms), period, digits, algo, offsetSteps})
export async function code(secret, { t = Date.now(), period = 30, digits = 6, algo = 'SHA1', offsetSteps = 0, kind = 'totp' } = {}) {
  return hotp(toBytes(secret), stepOf(t, period) + offsetSteps, { digits, algo, kind });
}

// Counter-based code (HOTP, RFC 4226). The counter is the caller's; nothing here remembers it.
export async function hotpCode(secret, counter, { digits = 6, algo = 'SHA1' } = {}) {
  return hotp(toBytes(secret), counter, { digits, algo });
}

// trace(secret, opts): every intermediate value of one code, for people who want to see the algorithm.
// Pass {counter} for HOTP, otherwise the counter is floor(t / period). The code equals code()/hotpCode() for the same input.
export async function trace(secret, { t = Date.now(), period = 30, digits = 6, algo = 'SHA1', kind = 'totp', counter } = {}) {
  const bytes = toBytes(secret);
  const c = counter === undefined ? stepOf(t, period) : counter;
  const mac = await macOf(bytes, c, algo);
  const offset = mac[mac.length - 1] & 15;
  const bin = cut(mac);
  const hx = (u) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('');
  const out = kind === 'steam' ? steamFormat(bin) : String(bin % 10 ** digits).padStart(digits, '0');
  return {
    counter: BigInt(c).toString(), counterHex: BigInt(c).toString(16).padStart(16, '0'),
    mac: hx(mac), macBytes: mac.length, offset, window: hx(mac.slice(offset, offset + 4)),
    bin, binHex: bin.toString(16).padStart(8, '0'), code: out, algo, digits: kind === 'steam' ? 5 : digits, kind,
  };
}

// Two consecutive codes (period N and N+1) for services that ask for two (AWS MFA resync).
export async function pair(secret, opts = {}) {
  const a = await code(secret, opts);
  const b = await code(secret, { ...opts, offsetSteps: (opts.offsetSteps || 0) + 1 });
  return [a, b];
}

// window(secret, from, to, opts): codes for steps from..to relative to now (e.g. -3..+1).
export async function window(secret, from, to, opts = {}) {
  const bytes = toBytes(secret);
  const { t = Date.now(), period = 30, digits = 6, algo = 'SHA1', kind = 'totp' } = opts;
  const base = stepOf(t, period);
  const out = [];
  for (let o = from; o <= to; o++) out.push({ offset: o, code: await hotp(bytes, base + o, { digits, algo, kind }) });
  return out;
}

// match(secret, code, opts): which step in +-range (default 3) gives this code. Closest to 0 wins. null if none.
export async function match(secret, given, opts = {}, range = 3) {
  const steam = opts.kind === 'steam';
  const c = String(given).trim().toUpperCase();
  if (!(steam ? /^[2-9BCDFGHJKMNPQRTVWXY]{5}$/ : /^\d{6,8}$/).test(c)) throw new Go2faError('BAD_CODE');
  const digits = steam ? 5 : c.length;
  const win = await window(secret, -range, range, { ...opts, digits });
  const hits = win.filter((w) => w.code === c).sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset));
  if (!hits.length) return null;
  const period = opts.period || 30;
  return { offset: hits[0].offset, seconds: hits[0].offset * period };
}

export function parseOtpauth(uri) {
  const raw = String(uri).trim();
  if (/^otpauth-migration:/i.test(raw)) throw new Go2faError('MIGRATION');
  let u;
  try { u = new URL(raw); } catch { throw new Go2faError('BAD_URI'); }
  if (u.protocol !== 'otpauth:') throw new Go2faError('BAD_URI');
  const host = u.hostname.toLowerCase();
  if (!['totp', 'hotp', 'steam'].includes(host)) throw new Go2faError('UNSUPPORTED', host);
  const p = u.searchParams;
  const sec = p.get('secret');
  if (!sec) throw new Go2faError('EMPTY');
  let label = '';
  try { label = decodeURIComponent(u.pathname.replace(/^\//, '')); } catch { label = u.pathname.replace(/^\//, ''); }
  let issuer = p.get('issuer') || '';
  if (!issuer && label.includes(':')) issuer = label.split(':')[0];
  // Steam shows up as otpauth://steam/…, as ?encoder=steam (KeePassXC, Aegis style) or as issuer "Steam".
  const steam = host === 'steam' || (p.get('encoder') || '').toLowerCase() === 'steam' || (host === 'totp' && issuer.trim().toLowerCase() === 'steam');
  const algo = (p.get('algorithm') || 'SHA1').toUpperCase().replace('-', '');
  if (!HASH[algo]) throw new Go2faError('BAD_ALGO', algo);
  const digits = steam ? 5 : parseInt(p.get('digits') || '6', 10);
  const period = parseInt(p.get('period') || '30', 10);
  if (![5, 6, 7, 8].includes(digits) || (!steam && digits === 5) || !(period >= 1 && period <= 300)) throw new Go2faError('BAD_URI');
  const out = { secret: secretBytes(sec), algo: steam ? 'SHA1' : algo, digits, period, issuer, label, kind: steam ? 'steam' : host };
  if (host === 'hotp') {
    const cs = p.get('counter');
    if (cs == null || !/^\d{1,15}$/.test(cs)) throw new Go2faError('BAD_URI');
    out.counter = Number(cs);
  }
  return out;
}

// parseInput: one secret of your own, or one otpauth:// URI. Lists and "uid|pass|2fa" lines are refused.
// opts.kind ('totp' | 'hotp' | 'steam') and opts.counter apply to a plain secret; an otpauth:// link brings its own.
export function parseInput(text, opts = {}) {
  const raw = String(text).trim();
  if (!raw) throw new Go2faError('EMPTY');
  if (raw.includes('|')) throw new Go2faError('PIPE');
  if (/[\r\n]/.test(raw)) throw new Go2faError('MULTILINE');
  if (/^otpauth(-migration)?:/i.test(raw)) return parseOtpauth(raw);
  const kind = opts.kind || 'totp';
  if (!['totp', 'hotp', 'steam'].includes(kind)) throw new Go2faError('BAD_URI');
  const out = { secret: secretBytes(raw), algo: 'SHA1', digits: kind === 'steam' ? 5 : 6, period: 30, issuer: '', label: '', kind };
  if (kind === 'hotp') out.counter = Math.max(0, Math.floor(Number(opts.counter) || 0));
  return out;
}
