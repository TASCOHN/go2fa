// node test/qrdecode.test.mjs: encoder -> raster -> decoder round trip (all versions, all masks, several scales, light-on-dark, damaged modules).
import * as Q from '../src/qr.js';
import { decode } from '../src/qrdecode.js';

let total = 0, ok = 0; const fails = [];
const check = (c, m) => { total++; if (c) ok++; else fails.push(m); };

function raster(qr, scale, { margin = 4, invert = false, noise = 0, flip = [] } = {}) {
  const n = qr.size + 2 * margin, W = n * scale;
  const data = new Uint8ClampedArray(W * W * 4);
  const dark = (r, c) => { let d = qr.get(r, c); if (flip.some(([fr, fc]) => fr === r && fc === c)) d = !d; return d; };
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const r = Math.floor(y / scale) - margin, c = Math.floor(x / scale) - margin;
    let d = r >= 0 && c >= 0 && r < qr.size && c < qr.size && dark(r, c);
    if (invert) d = !d;
    let v = d ? 20 : 235;
    if (noise) v = Math.max(0, Math.min(255, v + (Math.random() - 0.5) * noise));
    const i = (y * W + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { data, width: W, height: W };
}

const base = 'otpauth://totp/Acme:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Acme';
// every version at capacity, scale 3
for (let k = 1; k <= Q.MAX_VERSION; k++) {
  const s = (base + 'x'.repeat(400)).slice(0, Q.capacity(k));
  const got = decode(raster(Q.encode(s), 3));
  check(got === s, `v${k} cap round trip`);
}
// every mask, scales 2..8
for (let mask = 0; mask < 8; mask++) for (const sc of [2, 4, 7]) {
  const got = decode(raster(Q.encode(base, { mask }), sc));
  check(got === base, `mask ${mask} scale ${sc}`);
}
// light on dark
check(decode(raster(Q.encode(base), 4, { invert: true })) === base, 'inverted');
// noise
check(decode(raster(Q.encode(base), 5, { noise: 80 })) === base, 'noise 80');
// damaged data modules: RS must repair a few
{
  const qr = Q.encode(base);
  const flip = [[qr.size - 3, qr.size - 3], [qr.size - 4, qr.size - 5], [qr.size - 6, qr.size - 3], [qr.size - 9, qr.size - 4], [20, qr.size - 2], [18, qr.size - 3]];
  check(decode(raster(qr, 4, { flip })) === base, 'damaged 6 modules repaired');
}
// non-QR image
{
  const data = new Uint8ClampedArray(100 * 100 * 4).fill(255);
  check(decode({ data, width: 100, height: 100 }) === null, 'blank → null');
}
// unicode + a real-world style Steam link
{
  const s = 'otpauth://totp/Steam:acc?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Steam&encoder=steam';
  check(decode(raster(Q.encode(s), 4)) === s, 'steam link');
}
console.log(`${ok === total ? 'OK  ' : 'FAIL'} QR decode (encoder→raster→decoder): khớp ${ok}/${total}`);
for (const f of fails) console.log('  ' + f);
process.exit(ok === total ? 0 : 1);
