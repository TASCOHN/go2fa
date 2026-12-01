// go2fa developer helpers (used by /dev and /how-it-works). No dependencies. Nothing here stores or sends a secret.
import { Go2faError, base32Encode, trace } from './core.js';
import { selftest } from './selftest.js';

// Time text -> milliseconds. "" / "now"; unix seconds (up to 11 digits) or milliseconds (12+ digits); ISO 8601 (UTC when no zone).
export function parseWhen(text, nowMs = Date.now()) {
  const s = String(text ?? '').trim();
  if (!s || /^now$/i.test(s)) return nowMs;
  let ms;
  if (/^\d+$/.test(s)) ms = s.length >= 12 ? Number(s) : Number(s) * 1000;
  else if (/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.test(s)) {
    let iso = s.toUpperCase().replace(/\s+/, ' ').replace(' ', 'T').replace(/\s+/g, '');
    if (!iso.includes('T')) iso += 'T00:00:00';
    if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(iso)) iso += 'Z';
    ms = Date.parse(iso.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    const [y, mo, d] = s.slice(0, 10).split('-').map(Number); // Date.parse rolls 31 Feb over to March: refuse it
    const chk = new Date(Date.UTC(2000, mo - 1, d)); chk.setUTCFullYear(y);
    if (chk.getUTCMonth() !== mo - 1 || chk.getUTCDate() !== d) throw new Go2faError('BAD_TIME');
  } else throw new Go2faError('BAD_TIME');
  if (!Number.isFinite(ms) || ms < 0 || ms > 253402300799000) throw new Go2faError('BAD_TIME'); // year 0001..9999
  return ms;
}

// A fresh random secret for a developer wiring up 2FA: 20 bytes (160 bits, the RFC 4226 recommendation) as 32 Base32 characters.
export function newSecret(bytes = 20) {
  if (!(bytes >= 10 && bytes <= 64)) throw new Go2faError('BAD_URI', 'size');
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return { bytes: b, base32: base32Encode(b) };
}

// RFC 4226 Appendix D: secret "12345678901234567890", counters 0..9 -> 31-bit truncated value and the 6-digit HOTP.
const enc = (s) => new TextEncoder().encode(s);
const RFC4226 = {
  bin: [1284755224, 1094287082, 137359152, 1726969429, 1640338314, 868254676, 1918287922, 82162583, 673399871, 645520489],
  hotp: ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'],
};

// All published vectors this site can check on the spot: RFC 6238 Appendix B (18) + RFC 4226 Appendix D (20).
export async function runSelfTest() {
  const r = await selftest();
  let ok = r.ok, total = r.total;
  const lines = [...r.lines];
  let n = 0;
  for (let c = 0; c < 10; c++) {
    const tr = await trace(enc('12345678901234567890'), { counter: c });
    total += 2;
    if (tr.bin === RFC4226.bin[c]) { ok++; n++; }
    if (tr.code === RFC4226.hotp[c]) { ok++; n++; }
  }
  lines.push(`RFC 4226 HOTP (codes and 31-bit values): ${n}/20`);
  return { ok, total, lines };
}
