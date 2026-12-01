// node test/cli.test.mjs — CLI and MCP stdio checks. Prints khớp/tổng per group; exit 1 on any mismatch.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as C from '../src/core.js';
import { selftest } from '../src/selftest.js';

const bin = fileURLToPath(new URL('../bin/go2fa.mjs', import.meta.url));
const mcp = fileURLToPath(new URL('../mcp/server.mjs', import.meta.url));
const S = 'JBSWY3DPEHPK3PXP';
const S2 = 'MFRGGZDFMZTWQ2LKNNWG23TP';
const HOT = 'otpauth://hotp/lab?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&counter=0';
const STM = 'otpauth://steam/Steam:acc?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

let total = 0, ok = 0;
const fails = [];
const G = (name) => ({ name, t: 0, ok: 0 });
function check(g, cond, msg) { total++; g.t++; if (cond) { ok++; g.ok++; } else fails.push(`${g.name}: ${msg}`); }
const report = (g) => console.log(`${g.ok === g.t ? 'OK  ' : 'FAIL'} ${g.name}: khớp ${g.ok}/${g.t}`);
// a code printed "now" may roll over to the next step while the child process starts
const nowish = async (s, opt = {}) => [await C.code(s, opt), await C.code(s, { ...opt, t: Date.now() + 1500 }), await C.code(s, { ...opt, t: Date.now() - 1500 })];

// ---- CLI
{
  const g = G('CLI go2fa');
  const run = (args, env = {}, input) => spawnSync(process.execPath, [bin, ...args], { env: { ...process.env, GO2FA_SECRET: '', ...env }, input: input ?? '', encoding: 'utf8' });
  const st = await selftest();
  check(g, st.ok === 18 && st.total === 18, 'selftest module 18/18');
  const r1 = run(['selftest']);
  check(g, r1.status === 0 && /match 18\/18/.test(r1.stdout), 'go2fa selftest in ra "match 18/18"');
  const r2 = run(['code'], { GO2FA_SECRET: S });
  check(g, r2.status === 0 && (await nowish(S)).includes(r2.stdout.trim()), 'code từ biến môi trường khớp lõi');
  const r3 = run(['code'], {}, S + '\n');
  check(g, r3.status === 0 && /^\d{6}$/.test(r3.stdout.trim()), 'code từ stdin');
  const r4 = run(['code', S]);
  check(g, r4.status === 2 && !r4.stdout.includes(S) && !r4.stderr.includes(S), 'secret qua tham số bị từ chối và không bị in lại');
  const r5 = run(['code'], {}, 'abc|def|' + S);
  check(g, r5.status === 1 && r5.stdout === '', 'chuỗi có | bị từ chối, không in mã');
  const r6 = run(['check', await C.code(S, { offsetSteps: -1 })], { GO2FA_SECRET: S });
  check(g, r6.status === 0 && /-1 window/.test(r6.stdout), 'check nhận kỳ −1');
  const r7 = run(['code', '--next'], { GO2FA_SECRET: S });
  check(g, r7.status === 0 && /next code/.test(r7.stderr), 'code --next');
  const r8 = run(['code', '--digits', '8'], { GO2FA_SECRET: S });
  check(g, r8.status === 0 && /^\d{8}$/.test(r8.stdout.trim()), 'code --digits 8');
  const r9 = run(['wat']);
  check(g, r9.status === 2, 'lệnh lạ → mã thoát 2');
  // HOTP (RFC 4226 key "12345678901234567890" = GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ ... 20 bytes)
  const HS = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const h0 = run(['code', '--kind', 'hotp', '--counter', '0'], { GO2FA_SECRET: HS });
  check(g, h0.status === 0 && h0.stdout.trim() === '755224' && /counter 0; not saved/.test(h0.stderr), 'hotp counter 0 = 755224 (RFC 4226)');
  const h1 = run(['code', '--kind', 'hotp', '--counter', '0', '--next'], { GO2FA_SECRET: HS });
  check(g, h1.stdout.trim() === '287082', 'hotp --next = counter 1 = 287082');
  const h2 = run(['code'], { GO2FA_SECRET: 'otpauth://hotp/x?secret=' + HS + '&counter=4' });
  check(g, h2.stdout.trim() === '338314', 'otpauth://hotp counter 4 = 338314');
  const h3 = run(['check', '123456', '--kind', 'hotp'], { GO2FA_SECRET: HS });
  check(g, h3.status === 2, 'check với hotp bị từ chối');
  const st1 = run(['code', '--kind', 'steam'], { GO2FA_SECRET: HS });
  check(g, st1.status === 0 && /^[2-9BCDFGHJKMNPQRTVWXY]{5}$/.test(st1.stdout.trim()) && (await nowish(HS, { kind: 'steam' })).includes(st1.stdout.trim()), 'steam 5 ký tự khớp lõi');
  // migrate: made-up accounts -> migration payloads -> CLI -> otpauth list
  {
    const M = await import('../src/migrate.js');
    const accts = [0, 1, 2, 3, 4, 5].map((i) => ({ secret: Uint8Array.from({ length: 20 }, (_, k) => (i * 31 + k * 7 + 3) & 255), name: 'user' + i, issuer: 'Site' + i, kind: i === 4 ? 'hotp' : 'totp', algo: 'SHA1', digits: 6, period: 30, counter: i === 4 ? 9 : 0 }));
    const parts = [accts.slice(0, 2), accts.slice(2, 4), accts.slice(4)].map((a, i) => M.buildMigration(a, { batchSize: 3, batchIndex: i, batchId: 42 }));
    const m1 = run(['migrate'], {}, [parts[2], parts[0], parts[1]].join('\n') + '\n');
    const lines = m1.stdout.trim().split('\n');
    check(g, m1.status === 0 && lines.length === 6 && lines.every((l, i) => C.parseOtpauth(l).issuer === 'Site' + i), 'migrate: 3 phần xáo trộn → 6 dòng otpauth đúng thứ tự');
    check(g, /unencrypted/.test(m1.stderr), 'migrate: cảnh báo chưa mã hóa trên stderr');
    const m2 = run(['migrate'], {}, parts[0] + '\n' + parts[2] + '\n');
    check(g, m2.status === 0 && /part\(s\) 2 of 3/.test(m2.stderr) && m2.stdout.trim().split('\n').length === 4, 'migrate: thiếu phần 2 → cảnh báo, vẫn in 4 dòng');
    const m3 = run(['migrate', '--format', 'aegis'], {}, parts.join('\n'));
    check(g, m3.status === 0 && JSON.parse(m3.stdout).db.entries.length === 6, 'migrate --format aegis ra JSON 6 mục');
    const m4 = run(['migrate', parts[0]]);
    check(g, m4.status === 2 && !m4.stdout.includes('data='), 'migrate: link qua tham số bị từ chối');
    const m5 = run(['migrate'], {}, 'otpauth-migration://offline?data=%%%\n');
    check(g, m5.status === 1 && m5.stdout === '', 'migrate: link hỏng → lỗi, không in gì ra stdout');
    const m6 = run(['migrate'], {}, parts[0] + '\n' + M.buildMigration(accts.slice(0, 1), { batchSize: 3, batchIndex: 1, batchId: 7 }) + '\n');
    check(g, m6.status === 1 && m6.stdout === '', 'migrate: hai lần xuất khác nhau → từ chối');
    const m7 = run(['code'], { GO2FA_SECRET: parts[0] });
    check(g, m7.status === 1 && /go2fa migrate/.test(m7.stderr), 'code với link migration chỉ sang "go2fa migrate"');
    const m8 = run(['migrate', '--format', 'nope'], {}, parts[0]);
    check(g, m8.status === 2, 'migrate --format lạ → 2');
  }
  const bk = run(['code', '--kind', 'wat'], { GO2FA_SECRET: HS });
  check(g, bk.status === 2, '--kind lạ → mã thoát 2');
  // the counter is never written to disk: run in an empty dir, nothing appears
  const dir0 = mkdtempSync(join(tmpdir(), 'go2fa-cwd-'));
  spawnSync(process.execPath, [bin, 'code', '--kind', 'hotp', '--counter', '9'], { cwd: dir0, env: { ...process.env, GO2FA_SECRET: HS }, encoding: 'utf8' });
  check(g, readdirSync(dir0).length === 0, 'hotp không ghi file nào (bộ đếm không lưu)');
  rmSync(dir0, { recursive: true, force: true });
  const src = readFileSync(bin, 'utf8') + readFileSync(mcp, 'utf8');
  check(g, !/writeFile|appendFile|createWriteStream|mkdirSync/.test(src), 'mã nguồn CLI/MCP không có lệnh ghi file');
  report(g);
}

// ---- MCP
{
  const g = G('MCP stdio (list_labels, totp_code, totp_check)');
  const dir = mkdtempSync(join(tmpdir(), 'go2fa-'));
  const file = join(dir, 'secrets.json');
  writeFileSync(file, JSON.stringify({ 'My Github': S }));
  const child = spawn(process.execPath, [mcp], { env: { ...process.env, GO2FA_FILE: file, GO2FA_SECRET_MAIL: S2, GO2FA_SECRET_COUNTER: HOT, GO2FA_SECRET_STEAMY: STM }, stdio: ['pipe', 'pipe', 'inherit'] });
  let all = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => { all += d; });
  const ask = async (id, method, params) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    for (let i = 0; i < 100; i++) {
      const hit = all.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === id);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 30));
    }
    return null;
  };
  const call = (id, name, args) => ask(id, 'tools/call', { name, arguments: args });
  const init = await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  check(g, init && init.result.serverInfo.name === 'go2fa' && !!init.result.capabilities.tools, 'initialize');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const list = await ask(2, 'tools/list', {});
  check(g, list && list.result.tools.map((x) => x.name).join() === 'list_labels,totp_code,hotp_code,totp_check', 'tools/list có đúng 4 công cụ');
  check(g, list && list.result.tools.every((x) => !Object.keys(x.inputSchema.properties).some((k) => /secret/i.test(k))), 'không công cụ nào nhận secret làm tham số');
  const c1 = await call(3, 'totp_code', { label: 'my github' });
  const t1 = c1 && c1.result.content[0].text;
  check(g, !!t1 && /^\d{6} /.test(t1) && (await nowish(S)).includes(t1.slice(0, 6)), 'totp_code theo nhãn từ file (không phân biệt hoa thường)');
  const c2 = await call(4, 'totp_code', { label: 'mail' });
  check(g, c2 && /^\d{6} /.test(c2.result.content[0].text) && (await nowish(S2)).includes(c2.result.content[0].text.slice(0, 6)), 'totp_code theo nhãn từ biến môi trường');
  const c3 = await call(5, 'totp_code', { label: S });
  check(g, c3 && c3.result.isError === true && !JSON.stringify(c3).includes(S), 'truyền secret làm nhãn bị từ chối và không bị in lại');
  const c4 = await call(6, 'totp_code', { label: 'khong-co' });
  check(g, c4 && c4.result.isError === true, 'nhãn lạ → lỗi');
  const c5 = await call(7, 'totp_check', { label: 'my github', code: await C.code(S, { offsetSteps: -1 }) });
  check(g, c5 && /-1 window/.test(c5.result.content[0].text), 'totp_check nhận kỳ −1');
  const m1 = await call(20, 'hotp_code', { label: 'counter', counter: 1 });
  check(g, m1 && m1.result.content[0].text.startsWith('287082 '), 'hotp_code counter 1 = 287082 (RFC 4226)');
  const m2 = await call(21, 'hotp_code', { label: 'counter', counter: 2 });
  check(g, m2 && m2.result.content[0].text.startsWith('359152 '), 'hotp_code không nhớ bộ đếm: counter 2 = 359152');
  const m3 = await call(22, 'hotp_code', { label: 'mail', counter: 1 });
  check(g, m3 && m3.result.isError === true, 'hotp_code với nhãn totp → lỗi');
  const m4 = await call(23, 'totp_code', { label: 'counter' });
  check(g, m4 && m4.result.isError === true, 'totp_code với nhãn hotp → lỗi');
  const m5 = await call(24, 'totp_code', { label: 'steamy' });
  check(g, m5 && /^[2-9BCDFGHJKMNPQRTVWXY]{5} /.test(m5.result.content[0].text), 'totp_code với nhãn Steam trả mã 5 ký tự');
  const m6 = await call(25, 'hotp_code', { label: 'counter', counter: -1 });
  check(g, m6 && m6.result.isError === true, 'counter âm → lỗi');
  const ll = await call(30, 'list_labels', {});
  const lt = ll && ll.result.content[0].text;
  check(g, !!lt && !ll.result.isError && lt.split('\n').sort().join('|') === ['COUNTER (hotp)', 'MAIL (totp)', 'My Github (totp)', 'STEAMY (steam)'].sort().join('|'), 'list_labels liệt kê nhãn và loại (file + biến môi trường)');
  check(g, !!lt && !lt.includes(S) && !lt.includes(S2.slice(0, 12)) && !lt.includes(file) && !/\d{6}/.test(lt), 'list_labels không trả secret, mã hay đường dẫn file');
  const bad = await call(8, 'xoa_het', {});
  check(g, bad && !!bad.error, 'công cụ lạ → lỗi JSON-RPC');
  check(g, !all.includes(S) && !all.includes(S2.slice(0, 12)), 'không secret nào xuất hiện trong toàn bộ đầu ra');
  child.kill();
  rmSync(dir, { recursive: true, force: true });
  report(g);
}

console.log(`\nTỔNG CLI+MCP: khớp ${ok}/${total}`);
if (fails.length) { console.log('\nSai:\n' + fails.slice(0, 20).join('\n')); process.exit(1); }
