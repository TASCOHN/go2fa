#!/usr/bin/env node
// go2fa CLI. The secret is read from stdin or the GO2FA_SECRET environment variable, never from arguments
// (arguments end up in shell history and process lists). Nothing is sent anywhere.
import { readFileSync } from 'node:fs';
import * as C from '../src/core.js';
import * as MG from '../src/migrate.js';
import { selftest } from '../src/selftest.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const HELP = `go2fa ${pkg.version} - local TOTP codes. For your own accounts only. Nothing is sent anywhere.

Usage
  go2fa code  [--next] [--kind totp|hotp|steam] [--counter N] [--digits 6|7|8] [--period N] [--algo SHA1|SHA256|SHA512]
  go2fa check <code>   [--kind totp|steam] [--digits ...] [--period N] [--algo ...]
  go2fa migrate [--format otpauth|aegis|bitwarden|2fas|ente]
  go2fa selftest
  go2fa --help | --version

The secret (Base32) or one otpauth:// link comes from the GO2FA_SECRET environment variable,
or from stdin (a hidden prompt when run in a terminal). It is never accepted as an argument.
  PowerShell:  $env:GO2FA_SECRET = Read-Host -MaskInput 'secret'; go2fa code
  bash:        read -rs GO2FA_SECRET && export GO2FA_SECRET && go2fa code
One secret at a time: lists and "id|password|2fa" lines are refused.
HOTP (counter-based): give --kind hotp --counter N, or an otpauth://hotp/ link (its counter is used). --next adds 1.
The counter is never saved: go2fa prints the code and forgets the number. Keep your own count.
Move accounts out of Google Authenticator: pipe the otpauth-migration:// link(s) (one per line, any order) to
  go2fa migrate > accounts.txt      (or GO2FA_SECRET for a single link)
It prints the accounts as an otpauth:// list (--format picks Aegis / Bitwarden / 2FAS JSON or Ente text). stdout is
unencrypted secrets: redirect it only to a place you trust and delete it after importing. Missing parts are reported on stderr.
Steam Guard: --kind steam, or an otpauth link with issuer Steam / encoder=steam / otpauth://steam/.
`;

const MSG = {
  EMPTY: 'No secret given.',
  BAD_CHAR: (e) => `Base32 has no "${e.detail}". Use letters A-Z and digits 2-7 only.`,
  TOO_SHORT: (e) => `Too short for a secret (${e.detail} characters; real ones have 16 or more).`,
  PIPE: 'This looks like a list or an "id|password|2fa" line. go2fa handles only your own single secret.',
  MULTILINE: 'This looks like a list. go2fa handles only your own single secret.',
  MIGRATION: 'This is a Google Authenticator export link. Use: go2fa migrate',
  BAD_MIGRATION: 'Could not read this Google Authenticator export. The link may be cut off.',
  OTHER_BATCH: 'These links belong to different exports. Pipe only the QR parts of one export.',
  BAD_URI: 'This otpauth:// link is not valid.',
  UNSUPPORTED: 'Only totp, hotp and steam links are supported.',
  BAD_ALGO: 'Unsupported algorithm.',
  BAD_CODE: 'A code is 6 to 8 digits.',
};
const fail = (msg, code = 1) => { process.stderr.write(msg + '\n'); process.exit(code); };
const explain = (e) => (e instanceof C.Go2faError ? (typeof MSG[e.code] === 'function' ? MSG[e.code](e) : MSG[e.code] || e.code) : String(e.message || e));

// ---- arguments: only non-secret options and the code for `check`
function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--next') o.next = true;
    else if (a === '--format' || a === '--digits' || a === '--period' || a === '--algo' || a === '--kind' || a === '--counter') {
      const v = argv[++i];
      if (v === undefined) fail(`${a} needs a value.`, 2);
      o[a.slice(2)] = v;
    } else if (a.startsWith('--')) fail(`Unknown option ${a}. Try --help.`, 2);
    else o._.push(a);
  }
  return o;
}

// ---- secret: env, then stdin (hidden prompt on a TTY)
function readHidden(prompt) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stderr.write(prompt);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    let buf = '';
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n' || c === '\u0004') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); process.stderr.write('\n'); return resolve(buf); }
        if (c === '\u0003') { stdin.setRawMode(false); process.stderr.write('\n'); process.exit(130); }
        if (c === '\u007f' || c === '\b') buf = buf.slice(0, -1); else buf += c;
      }
    };
    stdin.on('data', onData);
  });
}
async function readSecret() {
  if (process.env.GO2FA_SECRET) return process.env.GO2FA_SECRET;
  if (process.stdin.isTTY) return readHidden('Secret (input hidden): ');
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

function opts(o, parsed) {
  if (parsed.kind === 'steam') return { digits: 5, period: 30, algo: 'SHA1', kind: 'steam' };
  const digits = o.digits ? parseInt(o.digits, 10) : parsed.digits;
  const period = o.period ? parseInt(o.period, 10) : parsed.period;
  const algo = (o.algo || parsed.algo).toUpperCase().replace('-', '');
  if (![6, 7, 8].includes(digits)) fail('--digits must be 6, 7 or 8.', 2);
  if (!(period >= 1 && period <= 300)) fail('--period must be 1 to 300 seconds.', 2);
  return { digits, period, algo, kind: parsed.kind };
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') { process.stdout.write(HELP); return; }
  if (cmd === '--version' || cmd === '-v') { process.stdout.write(pkg.version + '\n'); return; }
  const o = parseArgs(rest);

  if (cmd === 'selftest') {
    const r = await selftest();
    for (const l of r.lines) process.stdout.write(l + '\n');
    process.stdout.write(`match ${r.ok}/${r.total}\n`);
    process.exit(r.ok === r.total ? 0 : 1);
  }

  if (cmd === 'migrate') {
    if (o._.length) fail('The link is never accepted as an argument. Pipe it to stdin. See --help.', 2);
    const fmt = (o.format || 'otpauth').toLowerCase();
    if (!MG.FORMATS[fmt]) fail('--format must be otpauth, aegis, bitwarden, 2fas or ente.', 2);
    const links = (await readSecret()).split(/\s+/).filter(Boolean);
    if (!links.length) fail('No link given. Pipe the otpauth-migration:// link(s) to stdin.');
    const batch = MG.newBatch();
    try { for (const l of links) MG.addPart(batch, MG.parseMigration(l)); } catch (e) { fail(explain(e)); }
    const miss = MG.missing(batch);
    if (miss.length) process.stderr.write(`warning: part(s) ${miss.join(', ')} of ${batch.size} are missing; output is incomplete.\n`);
    const accts = MG.accountsOf(batch);
    process.stdout.write(MG.FORMATS[fmt](accts));
    process.stderr.write(`(${accts.length} account(s); unencrypted secrets on stdout)\n`);
    return;
  }

  if (cmd === 'code' || cmd === 'check') {
    if (cmd === 'code' && o._.length) fail('The secret is never accepted as an argument. Use GO2FA_SECRET or stdin. See --help.', 2);
    if (cmd === 'check' && o._.length !== 1) fail('Usage: go2fa check <code>  (the secret comes from GO2FA_SECRET or stdin)', 2);
    let parsed;
    if (o.kind && !['totp', 'hotp', 'steam'].includes(o.kind)) fail('--kind must be totp, hotp or steam.', 2);
    if (o.counter !== undefined && !/^\d{1,15}$/.test(o.counter)) fail('--counter must be a whole number.', 2);
    try { parsed = C.parseInput(await readSecret(), { kind: o.kind, counter: o.counter }); } catch (e) { fail(explain(e)); }
    const p = opts(o, parsed);
    const t = Date.now();
    if (parsed.kind === 'hotp') {
      if (cmd === 'check') fail('check works for time-based codes. Counter codes have no time window.', 2);
      const n = parsed.counter + (o.next ? 1 : 0);
      process.stdout.write((await C.hotpCode(parsed.secret, n, { digits: p.digits, algo: p.algo })) + '\n');
      process.stderr.write(`(counter ${n}; not saved)\n`);
      return;
    }
    if (cmd === 'code') {
      const c = await C.code(parsed.secret, { t, ...p, offsetSteps: o.next ? 1 : 0 });
      const left = Math.ceil(p.period - ((t / 1000) % p.period));
      process.stdout.write(c + '\n');
      process.stderr.write(o.next ? `(next code, starts in ${left}s)\n` : `(valid for ${left}s)\n`);
      return;
    }
    try {
      const m = await C.match(parsed.secret, o._[0], { t, ...p });
      if (!m) { process.stdout.write('no match within +-3 windows\n'); process.exit(1); }
      process.stdout.write(m.offset === 0 ? 'match: current window\n' : `match: ${m.offset > 0 ? '+' : ''}${m.offset} window(s) (${m.seconds > 0 ? '+' : ''}${m.seconds}s)\n`);
    } catch (e) { fail(explain(e)); }
    return;
  }
  fail(`Unknown command "${cmd}". Try --help.`, 2);
}
main().catch((e) => fail(explain(e)));
