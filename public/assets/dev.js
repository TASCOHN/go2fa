// /dev: compute a code for any time and show every step, run the RFC vectors, make a random secret. All in this tab.
import './page.js';
import { t } from './i18n.js';
import * as C from './core.js';
import * as MG from './migrate.js';
import { parseWhen, newSecret, runSelfTest } from './devtools.js';

const $ = (s) => document.querySelector(s);
const MAXC = (1n << 64n) - 1n;
let gen = 0;

function errText(e) {
  const code = e && e.code;
  if (code === 'BAD_CHAR') return t('err.BAD_CHAR', { c: e.detail });
  return t(code ? 'err.' + code : 'err.PARSE');
}
function showErr(msg) { const el = $('#dv-err'); el.textContent = msg || ''; el.classList.toggle('on', !!msg); }
function row(dl, key, vars, value, cls) {
  const dt = document.createElement('dt'); dt.textContent = t(key, vars);
  const dd = document.createElement('dd'); if (cls) dd.className = cls;
  if (Array.isArray(value)) for (const [txt, mark] of value) { if (!txt) continue; if (mark) { const m = document.createElement('mark'); m.textContent = txt; dd.append(m); } else dd.append(txt); }
  else dd.textContent = value;
  dl.append(dt, dd);
}

// ---- 1. code at any time
async function compute() {
  const me = ++gen;
  const out = $('#dv-out');
  const kind = $('#dv-kind').value;
  $('#dv-counter-box').hidden = kind !== 'hotp';
  $('#dv-when-box').hidden = kind === 'hotp';
  $('#dv-algo').disabled = $('#dv-digits').disabled = kind === 'steam';
  const raw = $('#dv-secret').value;
  if (!raw.trim()) { showErr(''); out.textContent = ''; const p = document.createElement('p'); p.className = 'small muted'; p.textContent = t('dev.need'); out.append(p); return; }
  try {
    const bytes = C.base32Decode(raw);
    const period = Number($('#dv-period').value), digits = Number($('#dv-digits').value);
    if (!Number.isInteger(period) || period < 1 || period > 3600) throw new C.Go2faError('BAD_NUM');
    const o = { period, digits, algo: kind === 'steam' ? 'SHA1' : $('#dv-algo').value, kind: kind === 'steam' ? 'steam' : 'totp' };
    let ms = null;
    if (kind === 'hotp') {
      const c = $('#dv-counter').value.trim();
      if (!/^\d{1,20}$/.test(c) || BigInt(c) > MAXC) throw new C.Go2faError('BAD_NUM');
      o.counter = BigInt(c);
    } else { ms = parseWhen($('#dv-when').value); o.t = ms; }
    const tr = await C.trace(bytes, o);
    if (me !== gen) return;
    showErr('');
    const dl = document.createElement('dl'); dl.className = 'dvout';
    if (ms !== null) row(dl, 'dev.r.time', null, `${new Date(ms).toISOString()} · ${Math.floor(ms / 1000)}`);
    row(dl, 'dev.r.counter', null, tr.counter);
    row(dl, 'dev.r.counterhex', null, tr.counterHex, 'hex');
    const m = tr.mac, i = tr.offset * 2;
    row(dl, 'dev.r.mac', { algo: tr.algo.replace('SHA', 'SHA-'), n: tr.macBytes }, [[m.slice(0, i), 0], [m.slice(i, i + 8), 1], [m.slice(i + 8), 0]], 'hex');
    row(dl, 'dev.r.offset', null, `${tr.offset} (0x${tr.offset.toString(16)})`);
    row(dl, 'dev.r.window', null, tr.window, 'hex');
    row(dl, 'dev.r.bin', null, `${tr.bin} (0x${tr.binHex})`);
    row(dl, 'dev.r.code', null, tr.code, 'big');
    out.textContent = ''; out.append(dl);
  } catch (e) {
    if (me !== gen) return;
    out.textContent = '';
    showErr(e && e.code === 'BAD_NUM' ? t('dev.badnum') : errText(e));
  }
}
for (const id of ['secret', 'when', 'kind', 'algo', 'digits', 'period', 'counter']) $('#dv-' + id).addEventListener('input', compute);
$('#dv-now').addEventListener('click', () => { $('#dv-when').value = ''; compute(); });
$('#dv-secret').addEventListener('input', () => { const i = $('#dv-secret'); if (/^[a-z0-9\s=-]*$/.test(i.value) && /[a-z]/.test(i.value)) { const a = i.selectionStart, b = i.selectionEnd; i.value = i.value.toUpperCase(); try { i.setSelectionRange(a, b); } catch { /* ignore */ } } });
setInterval(() => { if (!document.hidden && !$('#dv-when').value.trim() && $('#dv-kind').value !== 'hotp' && $('#dv-secret').value.trim()) compute(); }, 1000);

// ---- 2. test vectors
$('#dv-st').addEventListener('click', async () => {
  const r = await runSelfTest();
  $('#dv-st-out').textContent = [...r.lines, '', t('dev.st.res', { ok: r.ok, total: r.total })].join('\n');
});

// ---- 3. a fresh secret
const g = { bytes: null, uri: '' };
async function generate() {
  const s = newSecret(20);
  g.bytes = s.bytes;
  const issuer = $('#dv-issuer').value.trim(), name = $('#dv-account').value.trim() || 'account';
  g.uri = MG.otpauthUri({ secret: s.bytes, name, issuer, kind: 'totp', algo: 'SHA1', digits: 6, period: 30, counter: 0 });
  $('#dv-g-secret').textContent = s.base32;
  $('#dv-g-uri').textContent = g.uri;
  $('#dv-g-out').hidden = false;
  const box = $('#dv-g-qr'); box.textContent = '';
  try {
    const Q = await import('./qr.js');
    box.innerHTML = Q.toSvg(Q.encode(g.uri), { px: 6 });
    box.classList.add('blur');
  } catch { box.textContent = ''; }
  await firstCode();
}
async function firstCode() {
  if (!g.bytes) return;
  $('#dv-g-code').textContent = await C.code(g.bytes);
}
function wipeGenerated() {
  g.bytes = null; g.uri = '';
  for (const id of ['#dv-g-secret', '#dv-g-uri', '#dv-g-code']) $(id).textContent = '';
  $('#dv-g-qr').textContent = ''; $('#dv-g-out').hidden = true;
}
$('#dv-gen').addEventListener('click', generate);
const flip = () => $('#dv-g-qr').classList.toggle('blur');
$('#dv-g-qr').addEventListener('click', flip);
$('#dv-g-qr').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
for (const b of document.querySelectorAll('[data-copy]')) b.addEventListener('click', async () => {
  const v = $(b.dataset.copy).textContent;
  if (!v) return;
  const old = b.textContent;
  try { await navigator.clipboard.writeText(v); b.textContent = t('copied'); } catch { b.textContent = t('copyfail'); }
  setTimeout(() => { b.textContent = t('copy'); }, 1500);
});
setInterval(() => { if (!document.hidden) firstCode(); }, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) wipeGenerated(); });
document.addEventListener('langchange', compute);
compute();
