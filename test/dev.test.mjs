// node test/dev.test.mjs: trace(), time parsing, secret generation, RFC vectors and the generated /dev and /how-it-works pages.
// Prints khớp/tổng; exit 1 on any mismatch. All secrets are made up here. HMAC is cross-checked with node:crypto and the `otpauth` library.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as OTPAuth from 'otpauth';
import * as C from '../src/core.js';
import { parseWhen, newSecret, runSelfTest } from '../src/devtools.js';

let total = 0, ok = 0; const fails = [];
const G = (name) => ({ name, t: 0, ok: 0 });
const check = (g, c, m) => { total++; g.t++; if (c) { ok++; g.ok++; } else fails.push(`${g.name}: ${m}`); };
const report = (g) => console.log(`${g.ok === g.t ? 'OK  ' : 'FAIL'} ${g.name}: khớp ${g.ok}/${g.t}`);
let seed = 424242;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
const timeCode = (fn) => { try { fn(); return null; } catch (e) { return e instanceof C.Go2faError ? e.code : 'OTHER:' + (e && e.message); } };

// ---- 1. trace(): same code as code()/hotpCode(), HMAC equals node:crypto, code equals the otpauth library
{
  const g = G('trace: codigo, HMAC y libreria independiente');
  for (let k = 0; k < 150; k++) {
    const secret = Uint8Array.from({ length: [10, 16, 20, 32, 64][rnd(5)] }, () => rnd(256));
    const algo = ['SHA1', 'SHA256', 'SHA512'][rnd(3)], digits = [6, 7, 8][rnd(3)], period = [15, 30, 60][rnd(3)];
    const t = rnd(2 ** 30) * 1000 + rnd(1000);
    const tr = await C.trace(secret, { t, period, digits, algo });
    check(g, tr.code === await C.code(secret, { t, period, digits, algo }), 'trace.code = code()');
    const counter = Math.floor(t / (period * 1000));
    const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
    const mac = createHmac(algo.toLowerCase(), secret).update(buf).digest();
    check(g, tr.mac === mac.toString('hex') && tr.macBytes === mac.length, 'mac = node:crypto');
    check(g, tr.counter === String(counter) && tr.counterHex === buf.toString('hex'), 'counter dec/hex');
    const off = mac[mac.length - 1] & 15;
    check(g, tr.offset === off && tr.window === mac.subarray(off, off + 4).toString('hex'), 'offset + ventana');
    const bin = (mac.readUInt32BE(off) & 0x7fffffff) >>> 0;
    check(g, tr.bin === bin && tr.binHex === bin.toString(16).padStart(8, '0'), 'valor 31 bit');
    const lib = new OTPAuth.TOTP({ secret: new OTPAuth.Secret({ buffer: secret.buffer.slice(secret.byteOffset, secret.byteOffset + secret.length) }), algorithm: algo, digits, period });
    check(g, tr.code === lib.generate({ timestamp: t }), 'codigo = libreria otpauth');
    check(g, tr.code === String(bin % 10 ** digits).padStart(digits, '0'), 'bin mod 10^d');
  }
  // HOTP with a counter beyond 2^32, and a BigInt counter
  const s = new TextEncoder().encode('12345678901234567890');
  const big = 2n ** 40n + 5n;
  const a = await C.trace(s, { counter: big }), b = await C.hotpCode(s, big);
  check(g, a.code === b && a.counter === String(big) && a.counterHex === big.toString(16).padStart(16, '0'), 'contador > 2^32');
  const st = await C.trace(s, { counter: 1, kind: 'steam' });
  check(g, st.code === await C.hotp(s, 1, { kind: 'steam' }) && st.code.length === 5 && st.digits === 5, 'steam');
  report(g);
}

// ---- 2. published vectors (RFC 6238 App. B + RFC 4226 App. D)
{
  const g = G('vectores RFC en la pagina (runSelfTest)');
  const r = await runSelfTest();
  check(g, r.total === 38 && r.ok === 38, `ok ${r.ok}/${r.total}`);
  check(g, r.lines.length === 4 && /RFC 4226/.test(r.lines[3]), 'cuatro lineas de resumen');
  // a deliberately wrong expectation must not pass: counter 0 is not 755225
  const tr = await C.trace(new TextEncoder().encode('12345678901234567890'), { counter: 0 });
  check(g, tr.code === '755224' && tr.code !== '755225' && tr.bin === 1284755224, 'RFC 4226 contador 0');
  report(g);
}

// ---- 3. parseWhen
{
  const g = G('parseWhen: formatos de hora');
  const NOW = 1700000000123;
  const T = [
    ['', NOW], ['now', NOW], ['  NOW ', NOW],
    ['0', 0], ['59', 59000], ['1700000000', 1700000000000], ['99999999999', 99999999999000],
    ['1700000000123', 1700000000123], ['253402300799000', 253402300799000],
    ['2026-12-01T10:00:00Z', Date.UTC(2026, 11, 1, 10)], ['2026-12-01 10:00', Date.UTC(2026, 11, 1, 10)],
    ['2026-12-01', Date.UTC(2026, 11, 1)], ['2026-12-01T10:00:00+07:00', Date.UTC(2026, 11, 1, 3)],
    ['2026-12-01T10:00:00+0700', Date.UTC(2026, 11, 1, 3)], ['2026-12-01T10:00:00.250Z', Date.UTC(2026, 11, 1, 10) + 250],
    ['2026-12-01T10:00:00', Date.UTC(2026, 11, 1, 10)], ['2026-12-01t10:00z', Date.UTC(2026, 11, 1, 10)],
  ];
  for (const [i, want] of T) { let got; try { got = parseWhen(i, NOW); } catch (e) { got = 'ERR ' + e.code; } check(g, got === want, `${JSON.stringify(i)} -> ${got}, quiero ${want}`); }
  for (const bad of ['yesterday', '-5', '1e9', '12:00', '2026-13-01', '2026-02-31T00:00:00Z', '2026-12-01T25:00:00Z', '0x10', '1.5', 'now+1', '99999999999999999999', '2026/12/01', '١٢٣', '9999-12-31T23:59:59Z-', '10000-01-01']) {
    check(g, timeCode(() => parseWhen(bad, NOW)) === 'BAD_TIME', `rechaza ${JSON.stringify(bad)}`);
  }
  check(g, parseWhen('9999-12-31T23:59:59Z', NOW) === 253402300799000, 'ano 9999');
  let other = 0;
  for (let k = 0; k < 2000; k++) {
    const s = Array.from({ length: rnd(20) }, () => String.fromCharCode(32 + rnd(95))).join('');
    const e = timeCode(() => parseWhen(s, NOW));
    if (e && e !== 'BAD_TIME') other++;
  }
  check(g, other === 0, 'fuzz 2000: solo BAD_TIME como error');
  report(g);
}

// ---- 4. newSecret
{
  const g = G('newSecret: secreto aleatorio');
  const seen = new Set(); let allOk = true, ones = 0, bits = 0;
  for (let k = 0; k < 300; k++) {
    const s = newSecret();
    if (!(s.bytes.length === 20 && /^[A-Z2-7]{32}$/.test(s.base32) && C.base32Encode(C.base32Decode(s.base32)) === s.base32 && hex(C.base32Decode(s.base32)) === hex(s.bytes))) allOk = false;
    seen.add(s.base32);
    for (const b of s.bytes) { for (let i = 0; i < 8; i++) { ones += (b >> i) & 1; bits++; } }
  }
  check(g, allOk, '20 bytes, 32 caracteres Base32, ida y vuelta');
  check(g, seen.size === 300, '300 secretos distintos');
  check(g, Math.abs(ones / bits - 0.5) < 0.02, `bits a 1 ~ 50% (${(ones / bits).toFixed(3)})`);
  check(g, newSecret(32).base32.length === 52 && newSecret(10).bytes.length === 10, 'tamanos 10 y 32');
  check(g, timeCode(() => newSecret(9)) === 'BAD_URI' && timeCode(() => newSecret(65)) === 'BAD_URI' && timeCode(() => newSecret(NaN)) === 'BAD_URI', 'tamano fuera de rango');
  const s = newSecret();
  const lib = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(s.base32) });
  check(g, await C.code(s.bytes, { t: 1700000000000 }) === lib.generate({ timestamp: 1700000000000 }), 'el secreto generado da el mismo codigo en otra libreria');
  report(g);
}

// ---- 5. generated pages
{
  const g = G('paginas /dev y /how-it-works');
  const rd = (p) => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
  const { S } = await import('../public/assets/i18n.js');
  const pages = { dev: '/dev', 'how-it-works': '/how-it-works' };
  const sitemap = rd('sitemap.xml'), llms = rd('llms.txt'), sw = rd('sw.js');
  for (const [file, path] of Object.entries(pages)) {
    const h = rd(file + '.html');
    check(g, h.includes(`<link rel="canonical" href="https://go2fa.app${path}">`), `${file}: canonical`);
    check(g, h.includes(`hreflang="vi" href="https://go2fa.app${path}?lang=vi"`) && h.includes('hreflang="x-default"'), `${file}: hreflang`);
    check(g, sitemap.includes(`<loc>https://go2fa.app${path}</loc>`) && sitemap.includes(`hreflang="vi" href="https://go2fa.app${path}?lang=vi"`), `${file}: sitemap`);
    check(g, llms.includes(`https://go2fa.app${path}`), `${file}: llms.txt`);
    check(g, sw.includes(`"${path}"`), `${file}: precache del SW`);
    const m = h.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
    let ld = null; try { ld = JSON.parse(m[1]); } catch { /* checked below */ }
    check(g, !!ld && ld['@context'] === 'https://schema.org', `${file}: JSON-LD valido`);
    // the only scripts are same-origin modules (CSP script-src 'self'); no external URL is loaded
    const srcs = [...h.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((x) => x[1]).filter((u) => !/^https:\/\/go2fa\.app/.test(u));
    check(g, srcs.every((u) => /github\.com\/TASCOHN\/go2fa|keyatlas\.vngroundtruth\.com/.test(u)), `${file}: sin recursos externos (${srcs.join(',')})`);
    check(g, !/<script(?![^>]*(?:type="module"|ld\+json))[^>]*>/.test(h) && !/\son[a-z]+="/.test(h) && !/<style/.test(h) && !/style="/.test(h), `${file}: sin script/estilo en linea`);
    // every data-i18n key exists in EN and VI; every id the script reads exists in the HTML
    const keys = [...h.matchAll(/data-i18n(?:-ph|-label)?="([^"]+)"/g)].map((x) => x[1]);
    check(g, keys.every((k) => k in S.en && k in S.vi), `${file}: claves i18n EN+VI (${keys.filter((k) => !(k in S.en && k in S.vi)).join(',')})`);
    const js = rd('assets/' + (file === 'dev' ? 'dev.js' : 'how.js'));
    const ids = [...js.matchAll(/\$\('#([a-z0-9-]+)'\)/g)].map((x) => x[1]).concat([...js.matchAll(/'#([a-z0-9-]+)'/g)].map((x) => x[1]));
    const missing = [...new Set(ids)].filter((id) => !id.endsWith('-')).filter((id) => !h.includes(`id="${id}"`));
    check(g, missing.length === 0, `${file}: ids que usa el script (${missing.join(',')})`);
    const dyn = [...js.matchAll(/\$\('#dv-' \+ id\)/g)].length ? ['secret', 'when', 'kind', 'algo', 'digits', 'period', 'counter'].filter((id) => !h.includes(`id="dv-${id}"`)) : [];
    check(g, dyn.length === 0, `${file}: ids dinamicos (${dyn.join(',')})`);
    const copyTargets = [...h.matchAll(/data-copy="#([^"]+)"/g)].map((x) => x[1]);
    check(g, copyTargets.every((id) => h.includes(`id="${id}"`)), `${file}: destinos de copiar`);
    if (file === 'how-it-works') {
      const faq = ld['@graph'].find((x) => x['@type'] === 'FAQPage');
      const art = ld['@graph'].find((x) => x['@type'] === 'Article');
      check(g, faq.mainEntity.length === 4 && faq.mainEntity.every((q) => h.includes(q.name.replace(/&/g, '&amp;')) && h.includes(q.acceptedAnswer.text.replace(/&/g, '&amp;'))), 'FAQ de JSON-LD = texto visible');
      check(g, art.headline === S.en['hw.h1'] && art.datePublished === '2026-12-01', 'Article');
    }
  }
  // the demo secret shown on /how-it-works is exactly the RFC ASCII secret
  check(g, rd('how-it-works.html').includes('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ') && C.base32Encode(new TextEncoder().encode('12345678901234567890')) === 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 'secreto de ejemplo = RFC');
  check(g, /\/dev/.test(rd('index.html')) && /\/how-it-works/.test(rd('index.html')), 'enlaces en el pie de index');
  // VI text is real Vietnamese, not a copy of EN
  const same = Object.keys(S.en).filter((k) => /^(dev|hw)\./.test(k) && S.en[k] === S.vi[k] && /[a-z]{4}/.test(S.en[k]));
  check(g, same.every((k) => /^(dev\.k\.|dev\.secret|dev\.g\.issuer|dev\.g\.secret|dev\.when\.ph)/.test(k)), `VI distinto de EN (${same.join(',')})`);
  report(g);
}

console.log(`\nTỔNG: khớp ${ok}/${total}`);
if (fails.length) { console.log(fails.slice(0, 20).join('\n')); process.exit(1); }
