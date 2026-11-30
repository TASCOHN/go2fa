// go2fa QR encoder: byte mode, error correction level M, versions 1-14 (capacity(14) = 213 bytes). No dependencies.
// Written from ISO/IEC 18004 for this project; checked against an independent encoder in test/qr.test.mjs.
// encode(text) -> { size, get(row, col) -> bool }.   toSvg(qr) -> string (class-free, presentation attributes only).

// [blocks1, total1, data1, (blocks2, total2, data2)] per version, level M
const RS = [[1, 26, 16], [1, 44, 28], [1, 70, 44], [2, 50, 32], [2, 67, 43], [4, 43, 27], [4, 49, 31], [2, 60, 38, 2, 61, 39],
  [3, 58, 36, 2, 59, 37], [4, 69, 43, 1, 70, 44], [1, 80, 50, 4, 81, 51], [6, 58, 36, 2, 59, 37], [8, 59, 37, 1, 60, 38], [4, 64, 40, 5, 65, 41]];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66]];
export const MAX_VERSION = RS.length;

const blocksOf = (v) => {
  const r = RS[v - 1], out = [];
  for (let i = 0; i < r.length; i += 3) for (let k = 0; k < r[i]; k++) out.push({ total: r[i + 1], data: r[i + 2] });
  return out;
};
const dataCap = (v) => blocksOf(v).reduce((a, b) => a + b.data, 0);
export const capacity = (v) => dataCap(v) - (v < 10 ? 2 : 3); // bytes of payload: mode+count header takes 12 or 20 bits

// ---- Reed-Solomon over GF(256), polynomial 0x11d
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function rsRemainder(data, ecLen) {
  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) { next[j] ^= gen[j]; next[j + 1] ^= mul(gen[j], EXP[i]); }
    gen = next;
  }
  const rem = new Array(ecLen).fill(0);
  for (const d of data) {
    const f = d ^ rem.shift();
    rem.push(0);
    if (f) for (let i = 0; i < ecLen; i++) rem[i] ^= mul(gen[i + 1], f);
  }
  return rem;
}

function bch(value, poly, bits) {
  const top = (x) => 31 - Math.clz32(x);
  let v = value << bits;
  while (v && top(v) >= top(poly)) v ^= poly << (top(v) - top(poly));
  return (value << bits) | v;
}

function buildCodewords(bytes, v) {
  const cap = dataCap(v);
  const bits = [];
  const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  for (let i = 0; i < 4 && bits.length < cap * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const cw = [];
  for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0; cw.length < cap; pad ^= 1) cw.push(pad ? 0x11 : 0xec);
  // split into blocks, add EC, interleave
  const blocks = blocksOf(v);
  let pos = 0;
  const datas = [], ecs = [];
  for (const b of blocks) {
    const d = cw.slice(pos, pos + b.data); pos += b.data;
    datas.push(d); ecs.push(rsRemainder(d, b.total - b.data));
  }
  const out = [];
  const maxD = Math.max(...blocks.map((b) => b.data)), maxE = Math.max(...blocks.map((b, i) => ecs[i].length));
  for (let i = 0; i < maxD; i++) datas.forEach((d) => { if (i < d.length) out.push(d[i]); });
  for (let i = 0; i < maxE; i++) ecs.forEach((e) => { if (i < e.length) out.push(e[i]); });
  return out;
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r * c) % 3) + ((r + c) % 2)) % 2 === 0,
];

function penalty(m, n) {
  let p = 0;
  for (let pass = 0; pass < 2; pass++) { // rows then columns: runs of 5+ and finder-like 1011101 with 4 light on a side
    for (let a = 0; a < n; a++) {
      const line = [];
      for (let b = 0; b < n; b++) line.push(pass ? m[b][a] : m[a][b]);
      let run = 1;
      for (let i = 1; i < n; i++) {
        if (line[i] === line[i - 1]) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
      }
      for (let i = 0; i + 11 <= n; i++) {
        const w = line.slice(i, i + 11).map((x) => (x ? 1 : 0)).join('');
        if (w === '10111010000' || w === '00001011101') p += 40;
      }
    }
  }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
  let dark = 0;
  for (const row of m) for (const x of row) if (x) dark++;
  p += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return p;
}

function layout(v, cw, mask) {
  const n = 17 + 4 * v;
  const m = Array.from({ length: n }, () => new Array(n).fill(null));
  const set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) m[r][c] = x; };
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const inRing = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
      set(r0 + r, c0 + c, inRing);
    }
  };
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  for (let i = 8; i < n - 8; i++) { m[6][i] = i % 2 === 0; m[i][6] = i % 2 === 0; }
  const al = ALIGN[v - 1];
  for (const r of al) for (const c of al) {
    const lo = al[0], hi = al[al.length - 1];
    if ((r === lo && c === lo) || (r === lo && c === hi) || (r === hi && c === lo)) continue; // the three finder corners
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) m[r + dr][c + dc] = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
  }
  m[n - 8][8] = true; // dark module
  // format info (EC level M = 00)
  const fmt = bch((0 << 3) | mask, 0x537, 10) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const bit = ((fmt >> i) & 1) === 1;
    if (i < 6) m[i][8] = bit; else if (i < 8) m[i + 1][8] = bit; else m[n - 15 + i][8] = bit;
    if (i < 8) m[8][n - i - 1] = bit; else if (i < 9) m[8][15 - i] = bit; else m[8][15 - i - 1] = bit;
  }
  if (v >= 7) {
    const info = bch(v, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const bit = ((info >> i) & 1) === 1;
      m[Math.floor(i / 3)][(i % 3) + n - 11] = bit;
      m[(i % 3) + n - 11][Math.floor(i / 3)] = bit;
    }
  }
  // data, zigzag from the bottom right, skipping the timing column
  let inc = -1, row = n - 1, bitIdx = 7, byteIdx = 0;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (;;) {
      for (let k = 0; k < 2; k++) {
        if (m[row][col - k] === null) {
          let dark = byteIdx < cw.length ? ((cw[byteIdx] >>> bitIdx) & 1) === 1 : false;
          if (MASKS[mask](row, col - k)) dark = !dark;
          m[row][col - k] = dark;
          if (--bitIdx < 0) { byteIdx++; bitIdx = 7; }
        }
      }
      row += inc;
      if (row < 0 || row >= n) { row -= inc; inc = -inc; break; }
    }
  }
  return m;
}

// encode(text, { mask }): mask 0-7 forces a mask (tests); otherwise the lowest penalty wins.
export function encode(text, { mask } = {}) {
  const bytes = new TextEncoder().encode(String(text));
  let v = 1;
  while (v <= MAX_VERSION && bytes.length > capacity(v)) v++;
  if (v > MAX_VERSION) throw new RangeError('QR_TOO_LONG');
  const cw = buildCodewords(bytes, v);
  let best = null, bestMask = 0;
  const tries = mask === undefined ? [0, 1, 2, 3, 4, 5, 6, 7] : [mask];
  let bestP = Infinity;
  for (const mk of tries) {
    const m = layout(v, cw, mk);
    const p = tries.length === 1 ? 0 : penalty(m, m.length);
    if (p < bestP) { bestP = p; best = m; bestMask = mk; }
  }
  return { version: v, mask: bestMask, size: best.length, get: (r, c) => best[r][c] === true };
}

// SVG with presentation attributes only (the site's CSP forbids inline style). 4-module quiet zone.
export function toSvg(qr, { dark = '#000', light = '#fff', px = 4 } = {}) {
  const q = 4, n = qr.size + 2 * q;
  let d = '';
  for (let r = 0; r < qr.size; r++) {
    let c = 0;
    while (c < qr.size) {
      if (!qr.get(r, c)) { c++; continue; }
      let e = c; while (e < qr.size && qr.get(r, e)) e++;
      d += `M${c + q} ${r + q}h${e - c}v1h-${e - c}z`;
      c = e;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${n * px}" height="${n * px}" shape-rendering="crispEdges" role="img"><rect width="${n}" height="${n}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}
