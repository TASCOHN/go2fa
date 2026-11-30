// node test/migrate.test.mjs: Google Authenticator migration reader, merge, and exports. Prints khớp/tổng; exit 1 on any mismatch.
// All secrets here are made up by this test. Readers for the export formats are written independently of the writers.
import * as OTPAuth from 'otpauth';
import * as C from '../src/core.js';
import * as M from '../src/migrate.js';

let total = 0, ok = 0; const fails = [];
const G = (name) => ({ name, t: 0, ok: 0 });
const check = (g, c, m) => { total++; g.t++; if (c) { ok++; g.ok++; } else fails.push(`${g.name}: ${m}`); };
const report = (g) => console.log(`${g.ok === g.t ? 'OK  ' : 'FAIL'} ${g.name}: khớp ${g.ok}/${g.t}`);
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
let seed = 12345;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
const throwsCode = (fn) => { try { fn(); return null; } catch (e) { return e instanceof C.Go2faError ? e.code : 'OTHER:' + (e && e.message); } };

const NAMES = ['alice@example.com', 'bob', 'Zoë Ünïcode', 'tên tiếng Việt', 'a:b', 'x y', '日本語', ''];
const ISS = ['Example', 'GitHub', 'AWS', '', 'Công ty', 'Gmail'];
function fake(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const len = [10, 16, 20, 32, 64][rnd(5)];
    const secret = Uint8Array.from({ length: len }, () => rnd(256));
    const hot = rnd(4) === 0;
    out.push({ secret, name: NAMES[rnd(NAMES.length)] || 'acct' + i, issuer: ISS[rnd(ISS.length)], kind: hot ? 'hotp' : 'totp', algo: ['SHA1', 'SHA256', 'SHA512'][rnd(3)], digits: rnd(2) ? 6 : 8, period: 30, counter: hot ? rnd(1000000) : 0 });
  }
  return out;
}
const same = (a, b) => a.length === b.length && a.every((x, i) => hex(x.secret) === hex(b[i].secret) && x.name === b[i].name && x.issuer === b[i].issuer && x.kind === b[i].kind && x.algo === b[i].algo && x.digits === b[i].digits && x.counter === b[i].counter);
const tidyEq = (src) => src.map((a) => { const b = { ...a }; if (!b.issuer && b.name.includes(':')) { const k = b.name.indexOf(':'); b.issuer = b.name.slice(0, k).trim(); b.name = b.name.slice(k + 1).trim(); } return b; });

// ---- 1. a sample recalled from public Google Authenticator export write-ups (not re-fetched this session)
{
  const g = G('migration: muestra publica');
  const p = M.parseMigration('otpauth-migration://offline?data=CjEKCkhlbGxvId6tvu8SGEV4YW1wbGU6YWxpY2VAZ29vZ2xlLmNvbRoHRXhhbXBsZTAC');
  const a = p.accounts[0];
  check(g, p.accounts.length === 1, '1 cuenta');
  check(g, hex(a.secret) === '48656c6c6f21deadbeef', 'secret Hello!deadbeef');
  check(g, a.name === 'alice@google.com' && a.issuer === 'Example', 'nombre/emisor');
  check(g, a.kind === 'totp' && a.algo === 'SHA1' && a.digits === 6, 'totp sha1 6');
  check(g, M.otpauthUri(a) === 'otpauth://totp/Example%3Aalice%40google.com?secret=JBSWY3DPEHPK3PXP&issuer=Example'.replace('JBSWY3DPEHPK3PXP', C.base32Encode(a.secret)), 'uri');
  check(g, p.batchSize === 1 && p.batchIndex === 0, 'lote 1/1');
  report(g);
}

// ---- 2. build -> parse round trip (1 part)
{
  const g = G('migration: ida y vuelta 1 parte');
  for (let k = 0; k < 200; k++) {
    const src = fake(1 + rnd(8));
    const p = M.parseMigration(M.buildMigration(src, { batchId: rnd(2 ** 31) - 1000 }));
    check(g, same(p.accounts, tidyEq(src)), `ronda ${k}`);
  }
  report(g);
}

// ---- 3. multi-part: order, duplicates, missing, other batch
{
  const g = G('migration: varias partes');
  const src = fake(9);
  const parts = [src.slice(0, 3), src.slice(3, 6), src.slice(6)].map((a, i) => M.buildMigration(a, { batchSize: 3, batchIndex: i, batchId: -123456 }));
  for (const order of [[0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 1, 2, 0, 0], [2, 0, 1]]) {
    const b = M.newBatch();
    for (const i of order) M.addPart(b, M.parseMigration(parts[i]));
    check(g, M.missing(b).length === 0, 'completo ' + order);
    check(g, same(M.accountsOf(b), tidyEq(src)), 'orden estable ' + order);
  }
  const b = M.newBatch();
  check(g, M.addPart(b, M.parseMigration(parts[1])) === true, 'parte nueva');
  check(g, M.addPart(b, M.parseMigration(parts[1])) === false, 'parte repetida');
  check(g, JSON.stringify(M.missing(b)) === '[1,3]', 'faltan 1 y 3 (1-based)');
  const other = M.buildMigration(fake(2), { batchSize: 3, batchIndex: 0, batchId: 777 });
  check(g, throwsCode(() => M.addPart(b, M.parseMigration(other))) === 'OTHER_BATCH', 'otro lote rechazado');
  check(g, M.accountsOf(b).length === 3, 'el rechazo no toca lo cargado');
  // duplicate accounts across parts are merged
  const dupA = fake(2), b2 = M.newBatch();
  M.addPart(b2, M.parseMigration(M.buildMigration(dupA, { batchSize: 2, batchIndex: 0, batchId: 5 })));
  M.addPart(b2, M.parseMigration(M.buildMigration([dupA[0]], { batchSize: 2, batchIndex: 1, batchId: 5 })));
  check(g, M.accountsOf(b2).length === 2, 'duplicados fusionados');
  report(g);
}

// ---- 4. codes: converted otpauth gives the same codes as the independent otpauth library
{
  const g = G('migration: codigos vs libreria independiente');
  const src = fake(120);
  const p = M.parseMigration(M.buildMigration(src.slice(0, 60), { batchSize: 2, batchIndex: 0, batchId: 9 }));
  const q = M.parseMigration(M.buildMigration(src.slice(60), { batchSize: 2, batchIndex: 1, batchId: 9 }));
  const b = M.newBatch(); M.addPart(b, p); M.addPart(b, q);
  const accts = M.accountsOf(b);
  check(g, accts.length === 120, '120 cuentas');
  const t = 1_800_000_000_000;
  for (const a of accts) {
    const u = M.otpauthUri(a), parsed = C.parseOtpauth(u);
    const b32 = C.base32Encode(a.secret);
    if (a.kind === 'totp') {
      const mine = await C.code(parsed.secret, { t, algo: parsed.algo, digits: parsed.digits, period: parsed.period });
      const ref = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(b32), algorithm: a.algo, digits: a.digits, period: 30 }).generate({ timestamp: t });
      check(g, mine === ref, 'totp ' + b32);
    } else {
      const mine = await C.hotpCode(parsed.secret, parsed.counter, { digits: parsed.digits, algo: parsed.algo });
      const ref = new OTPAuth.HOTP({ secret: OTPAuth.Secret.fromBase32(b32), algorithm: a.algo, digits: a.digits, counter: a.counter }).generate({ counter: a.counter });
      check(g, mine === ref, 'hotp ' + b32);
    }
  }
  report(g);
}

// ---- 5. exports read back by independent readers
{
  const g = G('migration: exportes ida y vuelta');
  for (let k = 0; k < 40; k++) {
    const src = tidyEq(fake(1 + rnd(6)));
    const lines = M.toOtpauthList(src).trim().split('\n').map((u) => C.parseOtpauth(u));
    check(g, lines.length === src.length && lines.every((x, i) => hex(x.secret) === hex(src[i].secret) && x.kind === src[i].kind && x.algo === src[i].algo && x.digits === src[i].digits && (x.kind !== 'hotp' || x.counter === src[i].counter) && x.issuer === src[i].issuer), 'otpauth ' + k);
    check(g, M.toEnte(src) === M.toOtpauthList(src), 'ente = lista otpauth');

    const ae = JSON.parse(M.toAegis(src)).db.entries.map((e) => ({ secret: C.secretBytes(e.info.secret), name: e.name, issuer: e.issuer, kind: e.type, algo: e.info.algo, digits: e.info.digits, counter: e.info.counter || 0 }));
    check(g, same(ae, src), 'aegis ' + k);
    const aj = JSON.parse(M.toAegis(src));
    check(g, aj.version === 1 && aj.db.version === 2 && aj.header.slots === null && new Set(aj.db.entries.map((e) => e.uuid)).size === src.length, 'aegis forma ' + k);

    const bw = JSON.parse(M.toBitwarden(src)).items.map((it) => { const x = C.parseOtpauth(it.login.totp); return { secret: x.secret, name: it.login.username || '', issuer: x.issuer, kind: x.kind, algo: x.algo, digits: x.digits, counter: x.counter || 0 }; });
    check(g, same(bw, src.map((a) => ({ ...a, name: a.name || '' }))), 'bitwarden ' + k);
    check(g, JSON.parse(M.toBitwarden(src)).encrypted === false, 'bitwarden sin cifrar');

    const tw = JSON.parse(M.to2fas(src)).services.map((s) => ({ secret: C.secretBytes(s.secret), name: s.otp.account, issuer: s.otp.issuer, kind: s.otp.tokenType.toLowerCase(), algo: s.otp.algorithm, digits: s.otp.digits, counter: s.otp.counter }));
    check(g, same(tw, src), '2fas ' + k);
    // and the whole chain: export -> migration payload -> parse
    const back = M.parseMigration(M.buildMigration(src)).accounts;
    check(g, same(back, src), 'cadena ' + k);
  }
  report(g);
}

// ---- 6. hostile / broken input: only Go2faError, never another exception
{
  const g = G('migration: entrada rota');
  const good = M.buildMigration(fake(3));
  const data = new URL(good).searchParams.get('data');
  const cases = [
    ['', 'BAD_MIGRATION'], ['otpauth-migration://offline', 'BAD_MIGRATION'], ['otpauth-migration://offline?data=', 'BAD_MIGRATION'],
    ['otpauth-migration://offline?data=%%%', 'BAD_MIGRATION'], ['otpauth-migration://offline?data=A', 'BAD_MIGRATION'],
    ['otpauth://totp/x?secret=JBSWY3DPEHPK3PXP', 'BAD_MIGRATION'], ['otpauth-migration://offline?data=' + data.slice(0, 20), null],
    ['otpauth-migration://offline?data=' + 'A'.repeat(200000), 'BAD_MIGRATION'], [good + '\n' + good, 'MULTILINE'],
  ];
  for (const [u, want] of cases) {
    const got = throwsCode(() => M.parseMigration(u));
    if (want === null) check(g, got !== null && !String(got).startsWith('OTHER'), 'truncado ' + got);
    else check(g, got === want, `${u.slice(0, 40)} -> ${got}`);
  }
  // fuzz: flip, cut, extend bytes of a valid payload
  const raw = Buffer.from(data.replace(/ /g, '+'), 'base64');
  let weird = 0;
  for (let k = 0; k < 2000; k++) {
    const b = Buffer.from(raw);
    const mode = rnd(3);
    let x = b;
    if (mode === 0) b[rnd(b.length)] ^= 1 << rnd(8);
    else if (mode === 1) x = b.subarray(0, rnd(b.length));
    else x = Buffer.concat([b, Buffer.from([rnd(256), rnd(256), rnd(256)])]);
    const code = throwsCode(() => M.parseMigration('otpauth-migration://offline?data=' + encodeURIComponent(x.toString('base64'))));
    if (code && code.startsWith('OTHER')) { weird++; fails.push('fuzz: ' + code); }
  }
  check(g, weird === 0, 'fuzz 2000: solo Go2faError (' + weird + ' otras)');
  // url-encoding variants of the same data parse the same
  const std = data, urlsafe = std.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), spaced = std.replace(/\+/g, ' ');
  for (const d of [std, urlsafe, spaced, encodeURIComponent(std)]) check(g, throwsCode(() => M.parseMigration('otpauth-migration://offline?data=' + d)) === null, 'variante base64');
  // MD5 (algorithm 4) is refused with its own code; unknown algorithm 9 is a broken payload
  const raw1 = (algo) => { const inner = [0x0a, 4, 1, 2, 3, 4, 0x20, algo]; const body = [0x0a, inner.length, ...inner]; return 'otpauth-migration://offline?data=' + encodeURIComponent(Buffer.from(body).toString('base64')); };
  check(g, throwsCode(() => M.parseMigration(raw1(4))) === 'BAD_ALGO', 'MD5 -> BAD_ALGO');
  check(g, throwsCode(() => M.parseMigration(raw1(9))) === 'BAD_MIGRATION', 'algoritmo 9 -> BAD_MIGRATION');
  check(g, throwsCode(() => M.parseMigration(raw1(2))) === null, 'sha256 valido');
  report(g);
}

// ---- 6b. an issuer called "Steam" in a Google export is still a plain TOTP here (the migration reader never guesses Steam Guard)
{
  const g = G('migration: issuer Steam sigue siendo totp');
  const a = { secret: Uint8Array.from({ length: 20 }, (_, i) => i * 7 + 1), name: 'x', issuer: 'Steam', kind: 'totp', algo: 'SHA1', digits: 6, period: 30, counter: 0 };
  const p = M.parseMigration(M.buildMigration([a])).accounts[0];
  check(g, p.kind === 'totp' && p.digits === 6, 'kind totp, 6 digitos');
  const direct = await C.code(p.secret, { t: 1.8e12, algo: p.algo, digits: p.digits, period: p.period });
  const ref = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(C.base32Encode(p.secret)), digits: 6, period: 30 }).generate({ timestamp: 1.8e12 });
  check(g, direct === ref, 'codigo directo del objeto cuenta = libreria');
  report(g);
}

// ---- 7. core still refuses migration links in the normal box (they go through the migration card)
{
  const g = G('migration: el cuadro normal sigue cerrado');
  check(g, throwsCode(() => C.parseInput(M.buildMigration(fake(1)))) === 'MIGRATION', 'parseInput -> MIGRATION');
  report(g);
}

console.log(`TOTAL: khớp ${ok}/${total}`);
if (fails.length) { for (const f of fails.slice(0, 20)) console.log('  ✗ ' + f); process.exit(1); }
