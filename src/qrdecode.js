// go2fa QR decoder for screenshots, scans and frontal camera frames. Versions 1-40, levels L/M/Q/H, byte/alphanumeric/numeric modes.
// Written for this project (no dependency, no WASM). Limits: no perspective correction beyond an affine fit, no mirrored codes.
// decode({ data: RGBA Uint8ClampedArray, width, height }) -> string | null
import { RS_ALL, ALIGN_ALL } from './qrtable.js';

// ---- binarize (global Otsu on luminance); also tries the inverted image
function luminance({ data, width, height }) {
  const g = new Uint8Array(width * height);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
  return g;
}
function otsu(g) {
  const h = new Array(256).fill(0);
  for (const v of g) h[v]++;
  const total = g.length;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * h[i];
  let wB = 0, sB = 0, best = 0, thr = 128;
  for (let i = 0; i < 256; i++) {
    wB += h[i]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sB += i * h[i];
    const d = (sB / wB - (sum - sB) / wF) ** 2 * wB * wF;
    if (d > best) { best = d; thr = i; }
  }
  return thr;
}

// ---- finder patterns: runs dark:light:dark:dark:dark:light:dark ~ 1:1:3:1:1, confirmed vertically
function ratioOk(r) {
  const tot = r[0] + r[1] + r[2] + r[3] + r[4];
  if (tot < 7) return 0;
  const m = tot / 7, tol = m * 0.6;
  return Math.abs(r[0] - m) < tol && Math.abs(r[1] - m) < tol && Math.abs(r[2] - 3 * m) < 3 * tol && Math.abs(r[3] - m) < tol && Math.abs(r[4] - m) < tol ? m : 0;
}
function runsOf(len, getv) {
  const runs = []; // {v, start, n}
  let v = getv(0), start = 0;
  for (let i = 1; i <= len; i++) {
    if (i === len || getv(i) !== v) { runs.push({ v, start, n: i - start }); if (i < len) { v = getv(i); start = i; } }
  }
  return runs;
}
function scanRuns(runs, cb) {
  for (let i = 0; i + 4 < runs.length; i++) {
    if (runs[i].v !== 1) continue;
    const r = [runs[i].n, runs[i + 1].n, runs[i + 2].n, runs[i + 3].n, runs[i + 4].n];
    const m = ratioOk(r);
    if (m) cb(runs[i + 2].start + runs[i + 2].n / 2, m);
  }
}
// Diagonal check: the 1:1:3:1:1 profile must also hold along both diagonals (rejects stripe patterns in data).
function diagOk(bin, w, h, cx, cy) {
  const px = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : bin[Math.floor(y) * w + Math.floor(x)]);
  for (const [dx, dy] of [[1, 1], [1, -1]]) {
    if (px(cx, cy) !== 1) return false;
    const side = (sg) => { // dark run, light run, dark run outward from the centre
      const r = [0, 0, 0]; let k = 0, want = 1, x = cx, y = cy;
      for (let i = 0; i < 400 && k < 3; i++) {
        if (px(x, y) === want) r[k]++; else { k++; want ^= 1; if (k < 3) r[k]++; }
        x += sg * dx; y += sg * dy;
      }
      return r;
    };
    const a = side(1), b = side(-1);
    const r = [b[2], b[1], a[0] + b[0] - 1, a[1], a[2]];
    if (!ratioOk(r)) return false;
  }
  return true;
}
function findFinders(bin, w, h) {
  const found = [];
  for (let y = 0; y < h; y++) {
    scanRuns(runsOf(w, (x) => bin[y * w + x]), (cx, m) => {
      const x = Math.floor(cx);
      let vy = null;
      scanRuns(runsOf(h, (yy) => bin[yy * w + x]), (cy, m2) => { if (Math.abs(cy - y) < m * 3.5) vy = { cy, m2 }; });
      if (vy && diagOk(bin, w, h, cx, vy.cy)) found.push({ x: cx, y: vy.cy, m: (m + vy.m2) / 2 });
    });
  }
  const out = [];
  for (const f of found) {
    const n = out.find((o) => Math.hypot(o.x - f.x, o.y - f.y) < Math.max(o.m, f.m) * 3);
    if (n) { n.x = (n.x * n.c + f.x) / (n.c + 1); n.y = (n.y * n.c + f.y) / (n.c + 1); n.m = (n.m * n.c + f.m) / (n.c + 1); n.c++; } else out.push({ ...f, c: 1 });
  }
  return out.filter((f) => f.c >= 2).sort((a, b) => b.c - a.c).slice(0, 16);
}

const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
function pickThree(f) {
  let best = null, bestScore = Infinity;
  for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) for (let k = j + 1; k < f.length; k++) {
    const t = [f[i], f[j], f[k]];
    // corner = vertex opposite the longest side
    const ds = [d2(t[1], t[2]), d2(t[0], t[2]), d2(t[0], t[1])];
    const c = ds.indexOf(Math.max(...ds));
    const A = t[c], B = t[(c + 1) % 3], C = t[(c + 2) % 3];
    const ab = d2(A, B), ac = d2(A, C), bc = d2(B, C);
    const score = Math.abs(ab - ac) / Math.max(ab, ac) + Math.abs(ab + ac - bc) / bc + Math.abs(f[i].m - f[j].m) / f[i].m * 0.2;
    if (score < bestScore) { bestScore = score; best = [A, B, C]; }
  }
  if (!best || bestScore > 0.5) return null;
  let [A, B, C] = best; // A = top-left corner; orient B = top-right, C = bottom-left (y axis down: cross > 0)
  const cross = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
  if (cross < 0) [B, C] = [C, B];
  return { tl: A, tr: B, bl: C };
}

// ---- GF(256) + Reed-Solomon decoding (Berlekamp-Massey, Chien, Forney)
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const inv = (a) => EXP[255 - LOG[a]];
const pw = (a, e) => (e === 0 ? 1 : EXP[(LOG[a] * e) % 255]);
function rsCorrect(cw, ecLen) {
  const n = cw.length;
  const synd = (arr) => { const S = []; for (let i = 0; i < ecLen; i++) { let s = 0; for (let j = 0; j < n; j++) s = mul(s, EXP[i]) ^ arr[j]; S.push(s); } return S; };
  const S = synd(cw);
  if (!S.some(Boolean)) return cw;
  // Berlekamp-Massey -> error locator C(x)
  let C = [1], B = [1], L = 0, m = 1, b = 1;
  for (let i = 0; i < ecLen; i++) {
    let d = S[i];
    for (let j = 1; j <= L; j++) d ^= mul(C[j] || 0, S[i - j]);
    if (!d) { m++; continue; }
    const T = C.slice(), coef = mul(d, inv(b));
    while (C.length < B.length + m) C.push(0);
    for (let j = 0; j < B.length; j++) C[j + m] ^= mul(coef, B[j]);
    if (2 * L <= i) { L = i + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  if (L * 2 > ecLen) return null;
  const pos = [];
  for (let p = 0; p < n; p++) {
    const xinv = EXP[(n - 1 - p) % 255 === 0 ? 0 : 255 - ((n - 1 - p) % 255)];
    let v = 0;
    for (let j = 0; j < C.length; j++) if (C[j]) v ^= mul(C[j], pw(xinv, j));
    if (v === 0) pos.push(p);
  }
  if (pos.length !== L) return null;
  const omega = new Array(ecLen).fill(0);
  for (let i = 0; i < ecLen; i++) for (let j = 0; j < C.length && j <= i; j++) omega[i] ^= mul(C[j], S[i - j]);
  const out = cw.slice();
  for (const p of pos) {
    const xi = EXP[(n - 1 - p) % 255], xinv = inv(xi);
    let num = 0;
    for (let j = 0; j < omega.length; j++) if (omega[j]) num ^= mul(omega[j], pw(xinv, j));
    let den = 0;
    for (let j = 1; j < C.length; j += 2) if (C[j]) den ^= mul(C[j], pw(xinv, j - 1));
    if (!den) return null;
    out[p] ^= mul(mul(xi, num), inv(den));
  }
  return synd(out).some(Boolean) ? null : out;
}

// ---- format / layout
const LEVEL_BITS = [1, 0, 3, 2]; // L, M, Q, H indicator bits
const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r * c) % 3) + ((r + c) % 2)) % 2 === 0,
];
function bch(value, poly, bits) {
  const top = (x) => 31 - Math.clz32(x);
  let v = value << bits;
  while (v && top(v) >= top(poly)) v ^= poly << (top(v) - top(poly));
  return (value << bits) | v;
}
const FORMATS = [];
for (let lv = 0; lv < 4; lv++) for (let mk = 0; mk < 8; mk++) FORMATS.push({ lv, mk, bits: bch((LEVEL_BITS[lv] << 3) | mk, 0x537, 10) ^ 0x5412 });
const pop = (x) => { let n = 0; while (x) { n += x & 1; x >>= 1; } return n; };
function readFormat(get, n) {
  const a = [], b = [];
  for (let i = 0; i < 15; i++) {
    a.push(i < 6 ? get(i, 8) : i < 8 ? get(i + 1, 8) : get(n - 15 + i, 8));
    b.push(i < 8 ? get(8, n - i - 1) : i < 9 ? get(8, 15 - i) : get(8, 15 - i - 1));
  }
  const num = (arr) => arr.reduce((acc, bit, i) => acc | (bit << i), 0);
  let best = null, bd = 99;
  for (const w of [num(a), num(b)]) for (const f of FORMATS) { const d = pop(w ^ f.bits); if (d < bd) { bd = d; best = f; } }
  return bd <= 3 ? best : null;
}
function functionMask(v, n) {
  const f = Array.from({ length: n }, () => new Uint8Array(n));
  const fill = (r0, c0, h, w) => { for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) if (r >= 0 && c >= 0 && r < n && c < n) f[r][c] = 1; };
  fill(0, 0, 9, 9); fill(0, n - 8, 9, 8); fill(n - 8, 0, 8, 9);
  for (let i = 0; i < n; i++) { f[6][i] = 1; f[i][6] = 1; }
  const al = ALIGN_ALL[v - 1], lo = al[0], hi = al[al.length - 1];
  for (const r of al) for (const c of al) {
    if ((r === lo && c === lo) || (r === lo && c === hi) || (r === hi && c === lo)) continue;
    fill(r - 2, c - 2, 5, 5);
  }
  if (v >= 7) { fill(0, n - 11, 6, 3); fill(n - 11, 0, 3, 6); }
  return f;
}
function readStream(bits, v) {
  let p = 0;
  const take = (k) => { let x = 0; for (let i = 0; i < k; i++) x = (x << 1) | (bits[p++] || 0); return x; };
  const bytes = [];
  const ccBits = (mode) => {
    const g = v < 10 ? 0 : v < 27 ? 1 : 2;
    return { 1: [10, 12, 14], 2: [9, 11, 13], 4: [8, 16, 16] }[mode][g];
  };
  const AL = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  while (p + 4 <= bits.length) {
    const mode = take(4);
    if (mode === 0) break;
    if (mode === 4) { const n = take(ccBits(4)); for (let i = 0; i < n; i++) bytes.push(take(8)); }
    else if (mode === 2) {
      let n = take(ccBits(2));
      const s = [];
      while (n >= 2) { const x = take(11); s.push(AL[Math.floor(x / 45)], AL[x % 45]); n -= 2; }
      if (n === 1) s.push(AL[take(6)]);
      for (const ch of new TextEncoder().encode(s.join(''))) bytes.push(ch);
    } else if (mode === 1) {
      let n = take(ccBits(1)); let s = '';
      while (n >= 3) { s += String(take(10)).padStart(3, '0'); n -= 3; }
      if (n === 2) s += String(take(7)).padStart(2, '0'); else if (n === 1) s += String(take(4));
      for (const ch of new TextEncoder().encode(s)) bytes.push(ch);
    } else if (mode === 7) { take(8); } // ECI designator: ignore
    else return null; // kanji etc.: not needed for otpauth
  }
  return new TextDecoder().decode(Uint8Array.from(bytes));
}

function decodeMatrix(get, n) {
  const v = (n - 17) / 4;
  if (!Number.isInteger(v) || v < 1 || v > 40) return null;
  const fmt = readFormat(get, n);
  if (!fmt) return null;
  const fm = functionMask(v, n);
  const bits = [];
  let inc = -1, row = n - 1;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (;;) {
      for (let k = 0; k < 2; k++) {
        const c = col - k;
        if (!fm[row][c]) bits.push(get(row, c) ^ (MASKS[fmt.mk](row, c) ? 1 : 0));
      }
      row += inc;
      if (row < 0 || row >= n) { row -= inc; inc = -inc; break; }
    }
  }
  const cw = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) { let x = 0; for (let j = 0; j < 8; j++) x = (x << 1) | bits[i + j]; cw.push(x); }
  const spec = RS_ALL[v - 1][fmt.lv];
  const blocks = [];
  for (let i = 0; i < spec.length; i += 3) for (let k = 0; k < spec[i]; k++) blocks.push({ total: spec[i + 1], data: spec[i + 2] });
  const maxData = Math.max(...blocks.map((b) => b.data));
  const parts = blocks.map(() => []);
  let pos = 0;
  for (let i = 0; i < maxData; i++) blocks.forEach((b, bi) => { if (i < b.data) parts[bi].push(cw[pos++]); });
  const ecMax = blocks[0].total - blocks[0].data;
  for (let i = 0; i < ecMax; i++) blocks.forEach((b, bi) => { parts[bi].push(cw[pos++]); });
  const data = [];
  for (let bi = 0; bi < blocks.length; bi++) {
    const fixed = rsCorrect(parts[bi], blocks[bi].total - blocks[bi].data);
    if (!fixed) return null;
    for (let i = 0; i < blocks[bi].data; i++) data.push(fixed[i]);
  }
  const stream = [];
  for (const b of data) for (let i = 7; i >= 0; i--) stream.push((b >> i) & 1);
  return readStream(stream, v);
}

function tryBinary(bin, w, h) {
  const fs = findFinders(bin, w, h);
  if (fs.length < 3) return null;
  // try the best few triples, best score first
  const triples = [];
  const cands = fs.slice(0, 10);
  for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) for (let k = j + 1; k < cands.length; k++) triples.push([cands[i], cands[j], cands[k]]);
  for (const t of triples) {
    const p = pickThree(t);
    if (!p) continue;
    const { tl, tr, bl } = p;
    const m = (tl.m + tr.m + bl.m) / 3;
    const dist = (Math.hypot(tr.x - tl.x, tr.y - tl.y) + Math.hypot(bl.x - tl.x, bl.y - tl.y)) / 2;
    const est = dist / m + 7;
    for (const n of candidateSizes(est)) {
      const ux = (tr.x - tl.x) / (n - 7), uy = (tr.y - tl.y) / (n - 7);
      const vx = (bl.x - tl.x) / (n - 7), vy = (bl.y - tl.y) / (n - 7);
      const get = (r, c) => {
        const x = tl.x + (c + 0.5 - 3.5) * ux + (r + 0.5 - 3.5) * vx;
        const y = tl.y + (c + 0.5 - 3.5) * uy + (r + 0.5 - 3.5) * vy;
        const xi = Math.round(x - 0.5), yi = Math.round(y - 0.5);
        if (xi < 0 || yi < 0 || xi >= w || yi >= h) return 0;
        return bin[yi * w + xi];
      };
      let text = null;
      try { text = decodeMatrix(get, n); } catch { text = null; }
      if (text) return text;
    }
  }
  return null;
}
function candidateSizes(est) {
  const out = [];
  const base = Math.round((est - 17) / 4) * 4 + 17;
  for (const d of [0, -4, 4]) { const n = base + d; if (n >= 21 && n <= 177) out.push(n); }
  return out;
}

export function decode(img) {
  const { width: w, height: h } = img;
  const g = luminance(img);
  const thr = otsu(g);
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) bin[i] = g[i] <= thr ? 1 : 0; // 1 = dark
  let r = tryBinary(bin, w, h);
  if (r) return r;
  for (let i = 0; i < bin.length; i++) bin[i] ^= 1; // inverted (light-on-dark codes)
  return tryBinary(bin, w, h);
}
