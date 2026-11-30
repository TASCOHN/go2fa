// node test/cli.test.mjs — CLI and MCP stdio checks. Prints khớp/tổng per group; exit 1 on any mismatch.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as C from '../src/core.js';
import { selftest } from '../src/selftest.js';

const bin = fileURLToPath(new URL('../bin/go2fa.mjs', import.meta.url));
const mcp = fileURLToPath(new URL('../mcp/server.mjs', import.meta.url));
const S = 'JBSWY3DPEHPK3PXP';
const S2 = 'MFRGGZDFMZTWQ2LKNNWG23TP';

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
  report(g);
}

// ---- MCP
{
  const g = G('MCP stdio (totp_code, totp_check)');
  const dir = mkdtempSync(join(tmpdir(), 'go2fa-'));
  const file = join(dir, 'secrets.json');
  writeFileSync(file, JSON.stringify({ 'My Github': S }));
  const child = spawn(process.execPath, [mcp], { env: { ...process.env, GO2FA_FILE: file, GO2FA_SECRET_MAIL: S2 }, stdio: ['pipe', 'pipe', 'inherit'] });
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
  check(g, list && list.result.tools.map((x) => x.name).join() === 'totp_code,totp_check', 'tools/list có đúng 2 công cụ');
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
  const bad = await call(8, 'xoa_het', {});
  check(g, bad && !!bad.error, 'công cụ lạ → lỗi JSON-RPC');
  check(g, !all.includes(S) && !all.includes(S2.slice(0, 12)), 'không secret nào xuất hiện trong toàn bộ đầu ra');
  child.kill();
  rmSync(dir, { recursive: true, force: true });
  report(g);
}

console.log(`\nTỔNG CLI+MCP: khớp ${ok}/${total}`);
if (fails.length) { console.log('\nSai:\n' + fails.slice(0, 20).join('\n')); process.exit(1); }
