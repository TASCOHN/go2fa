// node test/qr.test.mjs: QR encoder checked against an independent encoder (Arase's qrcode.js, via qrcode-terminal's vendor copy).
// The reference is NOT shipped. Set GO2FA_QR_REF to its folder (…/qrcode-terminal/vendor/QRCode); without it the comparison is skipped and said so.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import * as Q from '../src/qr.js';

let total = 0, ok = 0; const fails = [];
const check = (c, m) => { total++; if (c) ok++; else fails.push(m); };
const REF = process.env.GO2FA_QR_REF || 'C:/Users/Admin/groundtruth-worker/app/node_modules/qrcode-terminal/vendor/QRCode';

if (!existsSync(REF + '/index.js')) {
  console.log('SKIP qr vs referencia: GO2FA_QR_REF khong tro toi thu muc qrcode (khop 0/0)');
} else {
  const require = createRequire(import.meta.url);
  const QRCode = require(REF + '/index.js');
  const samples = [
    'a', 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP',
    'otpauth://totp/Example:alice@google.com?secret=JBSWY3DPEHPK3PXP&issuer=Example',
    'otpauth://totp/' + 'A'.repeat(60) + '?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&algorithm=SHA256&digits=8&period=60',
    'x'.repeat(100), 'y'.repeat(150), 'otpauth://totp/z?secret=' + 'Q'.repeat(180), 'z'.repeat(213),
  ];
  for (let k = 1; k <= Q.MAX_VERSION; k++) samples.push('k'.repeat(Q.capacity(k))); // every version at its exact capacity
  let versions = new Set();
  for (const s of samples) {
    const v = (() => { let k = 1; while (s.length > Q.capacity(k)) k++; return k; })();
    versions.add(v);
    for (let mask = 0; mask < 8; mask++) {
      const mine = Q.encode(s, { mask });
      const ref = new QRCode(v, 0); // 0 = level M
      ref.addData(s); ref.makeImpl(false, mask);
      let same = mine.size === ref.getModuleCount();
      for (let r = 0; same && r < mine.size; r++) for (let c = 0; c < mine.size; c++) if (mine.get(r, c) !== ref.isDark(r, c)) { same = false; break; }
      check(same, `len=${s.length} v${v} mask ${mask} khac tham chieu`);
    }
  }
  console.log(`versions covered: ${[...versions].sort((a, b) => a - b).join(',')}`);
}
// own invariants
check(Q.encode('hello').version === 1, 'v1 for short text');
check(Q.capacity(14) >= 213, 'capacity v14 >= 213');
let threw = false; try { Q.encode('x'.repeat(400)); } catch { threw = true; }
check(threw, 'too long throws');
const svg = Q.toSvg(Q.encode('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP'));
check(svg.startsWith('<svg') && !/style=/.test(svg), 'svg has no inline style');
console.log(`${ok === total ? 'OK  ' : 'FAIL'} QR encoder: khớp ${ok}/${total}`);
for (const f of fails) console.log('  ' + f);
process.exit(ok === total ? 0 : 1);
