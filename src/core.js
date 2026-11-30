// go2fa core: TOTP (RFC 6238) on WebCrypto. No dependencies. Runs in browsers, Node >= 20, Workers.
// Nothing here stores or sends a secret.

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const HASH = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };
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
export async function hotp(bytes, counter, { digits = 6, algo = 'SHA1' } = {}) {
  const key = await hmacKey(bytes, algo);
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, BigInt(counter), false);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
  const o = mac[mac.length - 1] & 15;
  const bin = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

function toBytes(secret) {
  return typeof secret === 'string' ? secretBytes(secret) : secret;
}

export function stepOf(t, period = 30) {
  return Math.floor(t / (period * 1000));
}

// code(secret, {t (ms), period, digits, algo, offsetSteps})
export async function code(secret, { t = Date.now(), period = 30, digits = 6, algo = 'SHA1', offsetSteps = 0 } = {}) {
  return hotp(toBytes(secret), stepOf(t, period) + offsetSteps, { digits, algo });
}

// window(secret, from, to, opts): codes for steps from..to relative to now (e.g. -3..+1).
export async function window(secret, from, to, opts = {}) {
  const bytes = toBytes(secret);
  const { t = Date.now(), period = 30, digits = 6, algo = 'SHA1' } = opts;
  const base = stepOf(t, period);
  const out = [];
  for (let o = from; o <= to; o++) out.push({ offset: o, code: await hotp(bytes, base + o, { digits, algo }) });
  return out;
}

// match(secret, code, opts): which step in +-range (default 3) gives this code. Closest to 0 wins. null if none.
export async function match(secret, given, opts = {}, range = 3) {
  const c = String(given).trim();
  if (!/^\d{6,8}$/.test(c)) throw new Go2faError('BAD_CODE');
  const digits = c.length;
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
  const type = u.hostname.toLowerCase();
  if (type !== 'totp') throw new Go2faError('UNSUPPORTED', type);
  const p = u.searchParams;
  const sec = p.get('secret');
  if (!sec) throw new Go2faError('EMPTY');
  const algo = (p.get('algorithm') || 'SHA1').toUpperCase().replace('-', '');
  if (!HASH[algo]) throw new Go2faError('BAD_ALGO', algo);
  const digits = parseInt(p.get('digits') || '6', 10);
  const period = parseInt(p.get('period') || '30', 10);
  if (![6, 7, 8].includes(digits) || !(period >= 1 && period <= 300)) throw new Go2faError('BAD_URI');
  let label = '';
  try { label = decodeURIComponent(u.pathname.replace(/^\//, '')); } catch { label = u.pathname.replace(/^\//, ''); }
  let issuer = p.get('issuer') || '';
  if (!issuer && label.includes(':')) issuer = label.split(':')[0];
  return { secret: secretBytes(sec), algo, digits, period, issuer, label };
}

// parseInput: one secret of your own, or one otpauth:// URI. Lists and "uid|pass|2fa" lines are refused.
export function parseInput(text) {
  const raw = String(text).trim();
  if (!raw) throw new Go2faError('EMPTY');
  if (raw.includes('|')) throw new Go2faError('PIPE');
  if (/[\r\n]/.test(raw)) throw new Go2faError('MULTILINE');
  if (/^otpauth(-migration)?:/i.test(raw)) return parseOtpauth(raw);
  return { secret: secretBytes(raw), algo: 'SHA1', digits: 6, period: 30, issuer: '', label: '' };
}
