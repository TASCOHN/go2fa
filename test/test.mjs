// node test/test.mjs  — prints khớp/tổng per group; exit 1 on any mismatch.
import { webcrypto } from 'node:crypto';
import * as C from '../src/core.js';
import * as OTPAuth from 'otpauth';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { selftest } from '../src/selftest.js';
const bin = fileURLToPath(new URL('../bin/go2fa.mjs', import.meta.url));
const mcp = fileURLToPath(new URL('../mcp/server.mjs', import.meta.url));

let total = 0, ok = 0;
const fails = [];
function check(group, cond, msg) {
  total++; group.t++;
  if (cond) { ok++; group.ok++; } else fails.push(`${group.name}: ${msg}`);
}
const G = (name) => ({ name, t: 0, ok: 0 });
const report = (g) => console.log(`${g.ok === g.t ? 'OK  ' : 'FAIL'} ${g.name}: khớp ${g.ok}/${g.t}`);

// 1. RFC 6238 Appendix B (values copied from the RFC text). SHA256/SHA512 use the extended seeds
// (32 and 64 bytes of "1234567890…") as in the RFC reference implementation.
{
  const g = G('RFC 6238 Appendix B (3 thuật toán × 6 thời điểm, 8 chữ số)');
  const enc = (s) => new TextEncoder().encode(s);
  const seed = {
    SHA1: enc('12345678901234567890'),
    SHA256: enc('12345678901234567890123456789012'),
    SHA512: enc('1234567890123456789012345678901234567890123456789012345678901234'),
  };
  const times = [59, 1111111109, 1111111111, 1234567890, 2000000000, 20000000000];
  const exp = {
    SHA1: ['94287082', '07081804', '14050471', '89005924', '69279037', '65353130'],
    SHA256: ['46119246', '68084774', '67062674', '91819424', '90698825', '77737706'],
    SHA512: ['90693936', '25091201', '99943326', '93441116', '38618901', '47863826'],
  };
  for (const algo of Object.keys(seed)) {
    for (let i = 0; i < times.length; i++) {
      const got = await C.code(seed[algo], { t: times[i] * 1000, digits: 8, algo });
      check(g, got === exp[algo][i], `${algo} t=${times[i]} got ${got} want ${exp[algo][i]}`);
    }
  }
  report(g);
}

// 2. Cross-check against otpauth on random secret/time pairs.
{
  const g = G('Kiểm chéo với otpauth (ngẫu nhiên)');
  const N = 1500;
  const algos = ['SHA1', 'SHA256', 'SHA512'];
  for (let i = 0; i < N; i++) {
    const len = 10 + Math.floor(Math.random() * 55); // 10..64 bytes
    const raw = webcrypto.getRandomValues(new Uint8Array(len));
    const b32 = C.base32Encode(raw);
    const algo = algos[i % 3];
    const digits = i % 2 ? 8 : 6;
    const period = i % 4 < 3 ? 30 : 60;
    const t = Math.floor(Math.random() * 4e12); // up to year ~2096, ms
    const ref = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(b32), algorithm: algo, digits, period }).generate({ timestamp: t });
    const mine = await C.code(b32, { t, algo, digits, period });
    check(g, ref === mine, `len=${len} ${algo} d=${digits} p=${period} t=${t}: ${mine} vs ${ref}`);
  }
  report(g);
}

// 3. Period boundary: 29.999 s vs 30.000 s.
{
  const g = G('Ranh giới kỳ (29,999 s / 30,000 s / 59,999 s / 60,000 s)');
  const s = 'JBSWY3DPEHPK3PXP';
  const a = await C.code(s, { t: 29999 }), b = await C.code(s, { t: 30000 }), z = await C.code(s, { t: 0 });
  check(g, a === z, 'cùng kỳ 0 tại 29,999 s');
  check(g, a !== b, 'kỳ đổi tại 30,000 s');
  check(g, b === (await C.code(s, { t: 59999 })), 'cùng kỳ 1 tại 59,999 s');
  check(g, b !== (await C.code(s, { t: 60000 })), 'kỳ đổi tại 60,000 s');
  const p60a = await C.code(s, { t: 59999, period: 60 }), p60b = await C.code(s, { t: 60000, period: 60 });
  check(g, p60a !== p60b, 'chu kỳ 60 s đổi tại 60,000 s');
  report(g);
}

// 4. window() and match().
{
  const g = G('window() / match() ±3 kỳ');
  const s = 'JBSWY3DPEHPK3PXP';
  const t = 1700000000000;
  const w = await C.window(s, -3, 1, { t });
  check(g, w.length === 5 && w[0].offset === -3 && w[4].offset === 1, 'window −3…+1 có 5 phần tử');
  for (const off of [-3, -2, -1, 0, 1, 2, 3]) {
    const c = await C.code(s, { t, offsetSteps: off });
    const m = await C.match(s, c, { t });
    check(g, m && m.offset === off && m.seconds === off * 30, `match offset ${off}`);
  }
  const far = await C.code(s, { t, offsetSteps: 4 });
  check(g, (await C.match(s, far, { t })) === null, 'kỳ +4 không khớp');
  const m8 = await C.match(s, await C.code(s, { t, digits: 8, offsetSteps: -1 }), { t });
  check(g, m8 && m8.offset === -1, 'match 8 chữ số');
  let err = null; try { await C.match(s, '12ab', { t }); } catch (e) { err = e.code; }
  check(g, err === 'BAD_CODE', 'mã sai định dạng → BAD_CODE');
  report(g);
}

// 5. Input handling.
{
  const g = G('Nhập liệu và từ chối');
  const code = (f) => { try { f(); return null; } catch (e) { return e.code; } };
  check(g, code(() => C.parseInput('')) === 'EMPTY', 'rỗng');
  check(g, code(() => C.parseInput('abc|def|JBSWY3DPEHPK3PXP')) === 'PIPE', 'chuỗi có |');
  check(g, code(() => C.parseInput('JBSWY3DPEHPK3PXP\nJBSWY3DPEHPK3PXQ')) === 'MULTILINE', 'nhiều dòng');
  check(g, code(() => C.parseInput('JBSWY3DPEHPK3PX0')) === 'BAD_CHAR', 'ký tự 0');
  check(g, code(() => C.parseInput('JBSWY3DP')) === 'TOO_SHORT', 'quá ngắn');
  check(g, code(() => C.parseInput('otpauth-migration://offline?data=abc')) === 'MIGRATION', 'otpauth-migration');
  check(g, code(() => C.parseInput('otpauth://foo/x?secret=JBSWY3DPEHPK3PXP')) === 'UNSUPPORTED', 'loại lạ bị từ chối');
  check(g, code(() => C.parseInput('otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP')) === 'BAD_URI', 'hotp thiếu counter');
  check(g, code(() => C.parseInput('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&digits=5')) === 'BAD_URI', 'totp 5 chữ số không hợp lệ');
  const p = C.parseInput('jbsw y3dp-ehpk 3pxp==');
  check(g, p.digits === 6 && p.period === 30 && p.algo === 'SHA1' && p.secret.length === 10, 'chuẩn hoá khoảng trắng/gạch/chữ thường/=');
  const o = C.parseInput('otpauth://totp/Example:alice%40x.com?secret=JBSWY3DPEHPK3PXP&issuer=Example&algorithm=SHA256&digits=8&period=60');
  check(g, o.issuer === 'Example' && o.algo === 'SHA256' && o.digits === 8 && o.period === 60 && o.label === 'Example:alice@x.com', 'parseOtpauth đủ trường');
  check(g, C.base32Encode(C.base32Decode('MFRGGZDFMZTWQ2LK')) === 'MFRGGZDFMZTWQ2LK', 'base32 round-trip');
  report(g);
}

// 6. HOTP (RFC 4226 Appendix D), Steam Guard, consecutive pair.
{
  const g = G('HOTP RFC 4226 + Steam Guard + cặp mã');
  const enc = new TextEncoder().encode('12345678901234567890');
  const exp = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  for (let i = 0; i < 10; i++) check(g, (await C.hotpCode(enc, i)) === exp[i], `RFC 4226 counter ${i}`);
  for (let i = 0; i < 300; i++) {
    const raw = webcrypto.getRandomValues(new Uint8Array(20)), b32 = C.base32Encode(raw), counter = Math.floor(Math.random() * 2 ** 40);
    const ref = new OTPAuth.HOTP({ secret: OTPAuth.Secret.fromBase32(b32), counter: 0, digits: 6 }).generate({ counter });
    check(g, ref === (await C.hotpCode(b32, counter)), `hotp vs otpauth counter ${counter}`);
  }
  const h = C.parseInput('otpauth://hotp/Acme:bob?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&counter=7&issuer=Acme');
  check(g, h.kind === 'hotp' && h.counter === 7 && h.digits === 6, 'parse hotp counter');
  const hp = C.parseInput('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', { kind: 'hotp', counter: 3.9 });
  check(g, hp.kind === 'hotp' && hp.counter === 3, 'plain secret + kind hotp, counter floors');
  // Steam: independent re-implementation with node:crypto (different code path from WebCrypto core).
  // ⏳ A published fixed vector (steam-totp / KeePassXC tests) still to be added with its URL and commit.
  const { createHmac } = await import('node:crypto');
  const ALPHA = '23456789BCDFGHJKMNPQRTVWXY';
  const steamRef = (key, step) => {
    const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step));
    const mac = createHmac('sha1', key).update(b).digest();
    const o = mac[19] & 15;
    let n = ((mac[o] & 0x7f) << 24 | mac[o + 1] << 16 | mac[o + 2] << 8 | mac[o + 3]) >>> 0, out = '';
    for (let i = 0; i < 5; i++) { out += ALPHA[n % 26]; n = Math.floor(n / 26); }
    return out;
  };
  for (let i = 0; i < 300; i++) {
    const raw = webcrypto.getRandomValues(new Uint8Array(20)), t = Math.floor(Math.random() * 4e12);
    const mine = await C.code(C.base32Encode(raw), { t, kind: 'steam' });
    check(g, mine === steamRef(Buffer.from(raw), Math.floor(t / 30000)) && /^[2-9BCDFGHJKMNPQRTVWXY]{5}$/.test(mine), `steam ${mine}`);
  }
  check(g, (await C.code(enc, { t: 59000, kind: 'steam' })) === steamRef(Buffer.from(enc), 1), 'steam t=59 s');
  for (const u of ['otpauth://steam/Steam:acc?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 'otpauth://totp/Steam:acc?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Steam',
    'otpauth://totp/acc?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&encoder=steam']) {
    const p = C.parseInput(u);
    check(g, p.kind === 'steam' && p.digits === 5 && p.algo === 'SHA1', 'steam recognised: ' + u.slice(0, 32));
  }
  const sc = await C.code(enc, { t: 1e12, kind: 'steam', offsetSteps: -2 });
  const sm = await C.match(enc, sc, { t: 1e12, kind: 'steam' });
  check(g, sm && sm.offset === -2, 'match steam −2');
  const [a, b] = await C.pair('JBSWY3DPEHPK3PXP', { t: 1700000000000 });
  check(g, a === (await C.code('JBSWY3DPEHPK3PXP', { t: 1700000000000 })) && b === (await C.code('JBSWY3DPEHPK3PXP', { t: 1700000030000 })) && a !== b, 'pair = N, N+1');
  report(g);
}

console.log(`\nTỔNG: khớp ${ok}/${total}`);
if (fails.length) { console.log('\nSai:\n' + fails.slice(0, 20).join('\n')); process.exit(1); }
