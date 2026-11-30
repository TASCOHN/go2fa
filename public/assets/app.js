import * as C from './core.js';
import { initLang, applyLang, t, lang } from './i18n.js';
import { initTheme } from './theme.js';
import { decode as qrDecode } from './qrdecode.js';
import * as MG from './migrate.js';

const $ = (s, r = document) => r.querySelector(s);
const tpl = $('#cell');
const cellsEl = $('#cells');
const cells = [];
const state = { hide: false, old: false, timeOffset: 0, useServer: false, skew: null, wipeTimer: 0 };
const now = () => Date.now() + (state.useServer ? state.timeOffset : 0);
const fmt = (c) => (c.length === 8 ? c.slice(0, 4) + ' ' + c.slice(4) : c.length === 5 ? c : c.slice(0, 3) + ' ' + c.slice(3));
const RING = 94.25;

function makeCell(idx) {
  const root = tpl.content.firstElementChild.cloneNode(true);
  cellsEl.appendChild(root);
  $('.secret', root).id = 'secret-' + idx; $('.in-lbl', root).htmlFor = 'secret-' + idx;
  const c = {
    idx, root, parsed: null, step: -1, win: [], gen: 0,
    name: $('.cell-name', root), input: $('.secret', root), err: $('.err', root), codes: $('.codes', root),
    cur: $('.cur', root), nxt: $('.nxt', root), timer: $('.timer', root), left: $('.left', root), fg: $('.fg', root),
    old: $('.old', root), olist: $('.olist', root), msg: $('.copied-msg', root), remove: $('.remove', root),
    copyCur: $('.copy-cur', root), copyNxt: $('.copy-nxt', root),
    kindSel: $('.kind', root), ctrBox: $('.ctrbox', root), ctrIn: $('.counter', root), ctrNote: $('.ctr-note', root), hnext: $('.hnext', root),
  };
  c.input.addEventListener('input', () => { upcase(c.input); onInput(c); });
  c.input.addEventListener('blur', () => upcase(c.input, true));
  c.kindSel.addEventListener('change', () => { syncKind(c); if (c.input.value.trim()) onInput(c); });
  c.ctrIn.addEventListener('input', () => {
    if (!c.parsed || c.parsed.kind !== 'hotp') return;
    c.parsed.counter = Math.max(0, Math.floor(Number(c.ctrIn.value) || 0));
    refresh(c, true);
  });
  c.hnext.addEventListener('click', () => {
    if (!c.parsed || c.parsed.kind !== 'hotp') return;
    c.parsed.counter += 1; c.ctrIn.value = String(c.parsed.counter);
    refresh(c, true);
  });
  c.copyCur.addEventListener('click', () => copy(c, 0));
  c.copyNxt.addEventListener('click', () => copy(c, 1));
  if (idx === 1) { c.remove.hidden = false; c.remove.addEventListener('click', removeB); }
  cells.push(c);
  renderNames();
  return c;
}
function renderNames() {
  cells.forEach((c) => (c.name.textContent = t(c.idx === 0 ? 'cell.a' : 'cell.b')));
  const sel = $('#chk-which');
  sel.hidden = cells.length < 2;
  sel.innerHTML = '';
  cells.forEach((c) => { const o = document.createElement('option'); o.value = c.idx; o.textContent = t(c.idx === 0 ? 'cell.a' : 'cell.b'); sel.appendChild(o); });
}
function removeB() {
  const c = cells.pop();
  wipeCell(c); c.root.remove();
  $('#add').hidden = false;
  renderNames();
}
function wipeCell(c) {
  c.parsed = null; c.step = -1; c.win = []; c.gen++;
  c.input.value = ''; c.codes.classList.remove('on'); c.err.classList.remove('on'); c.err.textContent = '';
  c.cur.textContent = ''; c.nxt.textContent = ''; c.olist.textContent = '';
}

function errText(e) {
  const code = e && e.code;
  const key = 'err.' + code;
  const det = e && e.detail;
  if (code === 'BAD_CHAR') return t(key, { c: det });
  if (code === 'TOO_SHORT') return t(key, { n: det });
  return t(code ? key : 'err.PARSE');
}

// A plain Base32 secret is shown in capitals as you type. Links (otpauth://...) are never touched: their parameter names are case-sensitive.
function upcase(inp, final) {
  const v = inp.value;
  if (!/[a-z]/.test(v) || !/^[A-Za-z0-9\s=-]*$/.test(v)) return;
  const lo = v.trim().toLowerCase();
  if (!final && lo && 'otpauth-migration'.startsWith(lo)) return; // may still turn into a link
  const a = inp.selectionStart, b = inp.selectionEnd;
  inp.value = v.toUpperCase();
  try { inp.setSelectionRange(a, b); } catch { /* not supported for this input */ }
}

function syncKind(c) {
  const k = (c.parsed && c.parsed.kind) || c.kindSel.value;
  c.root.dataset.kind = k;
  c.ctrBox.hidden = k !== 'hotp'; c.ctrNote.hidden = k !== 'hotp';
}

async function onInput(c) {
  hideMk();
  const v = c.input.value;
  const gen = ++c.gen;
  c.err.classList.remove('on');
  if (/^\s*otpauth-migration:/i.test(v)) {
    c.parsed = null; c.step = -1; c.codes.classList.remove('on');
    if (addMigration(v.trim(), c.err)) c.input.value = '';
    return;
  }
  if (!v.trim()) { c.parsed = null; c.step = -1; c.codes.classList.remove('on'); return; }
  try {
    c.parsed = C.parseInput(v, { kind: c.kindSel.value, counter: c.ctrIn.value });
  } catch (e) {
    c.parsed = null; c.step = -1; c.codes.classList.remove('on');
    if (e && e.code === 'EMPTY') return;
    // typing a long secret: stay quiet on "too short" until the user pauses
    if (e && e.code === 'TOO_SHORT') { scheduleShort(c, e); return; }
    c.err.textContent = errText(e); c.err.classList.add('on');
    return;
  }
  if (c.parsed.kind !== c.kindSel.value) c.kindSel.value = c.parsed.kind;
  if (c.parsed.kind === 'hotp' && c.parsed.counter != null) c.ctrIn.value = String(c.parsed.counter);
  syncKind(c);
  await refresh(c, true, gen);
  if ($('#autocopy').checked) copy(c, 0);
}
let shortTimer = 0;
function scheduleShort(c, e) {
  clearTimeout(shortTimer);
  shortTimer = setTimeout(() => {
    if (!c.parsed && c.input.value.trim()) { c.err.textContent = errText(e); c.err.classList.add('on'); }
  }, 900);
}

async function refresh(c, force, gen = c.gen) {
  const p = c.parsed;
  if (!p) return;
  if (p.kind === 'hotp') {
    const code = await C.hotpCode(p.secret, p.counter, { digits: p.digits, algo: p.algo });
    if (gen !== c.gen || c.parsed !== p) return;
    c.step = -1; c.win = [{ offset: 0, code }];
    paint(c);
    return;
  }
  const tt = now();
  const step = C.stepOf(tt, p.period);
  if (!force && step === c.step) return;
  const win = await C.window(p.secret, -3, 1, { t: tt, period: p.period, digits: p.digits, algo: p.algo, kind: p.kind });
  if (gen !== c.gen || c.parsed !== p) return; // input changed meanwhile
  c.step = step; c.win = win;
  paint(c);
}
function paint(c) {
  if (!c.win.length) return;
  const by = (o) => c.win.find((w) => w.offset === o).code;
  c.codes.classList.add('on');
  c.codes.classList.toggle('masked', state.hide);
  if (c.parsed && c.parsed.kind === 'hotp') {
    c.cur.textContent = state.hide ? '••• •••' : fmt(by(0)); c.nxt.textContent = ''; c.olist.textContent = '';
    c.cur.setAttribute('aria-label', state.hide ? t('hidden.sr') : by(0).split('').join(' '));
    return;
  }
  c.cur.textContent = state.hide ? '••• •••' : fmt(by(0));
  c.nxt.textContent = state.hide ? '••• •••' : fmt(by(1));
  c.cur.setAttribute('aria-label', state.hide ? t('hidden.sr') : by(0).split('').join(' '));
  c.olist.textContent = '';
  for (const o of [-1, -2, -3]) {
    const s = document.createElement('span'); s.className = 'ov'; s.tabIndex = 0;
    s.textContent = state.hide ? '••• •••' : fmt(by(o));
    c.olist.appendChild(s);
  }
  c.old.classList.toggle('on', state.old && !document.hidden);
}
function tick() {
  const tt = now();
  for (const c of cells) {
    const p = c.parsed;
    if (!p || p.kind === 'hotp') continue;
    const secs = p.period - ((tt / 1000) % p.period);
    c.left.textContent = Math.ceil(secs) + ' ' + t('secs');
    c.fg.setAttribute('stroke-dashoffset', String((1 - secs / p.period) * RING));
    c.timer.classList.toggle('low', secs <= 5);
    if (C.stepOf(tt, p.period) !== c.step) refresh(c, false);
  }
  for (const r of mig.rows) if (r.a.kind !== 'hotp' && C.stepOf(tt, r.a.period) !== r.step) updateRow(r);
  if (pair.p) { if (cells.some((c) => c.parsed === pair.p)) renderPair(); else closePair(); }
}

// ---- copy
async function copy(c, which) {
  if (!c.win.length) return;
  const text = c.win.find((w) => w.offset === which).code;
  try {
    await navigator.clipboard.writeText(text);
    c.msg.textContent = t('copied');
    const btn = which ? c.copyNxt : c.copyCur;
    const old = btn.textContent; btn.textContent = t('copied');
    setTimeout(() => { btn.textContent = t('copy'); c.msg.textContent = ''; }, 1500);
    clearTimeout(state.wipeTimer);
    if ($('#wipe').checked) state.wipeTimer = setTimeout(() => { navigator.clipboard.writeText('').catch(() => {}); }, 30000);
  } catch {
    c.msg.textContent = t('copyfail');
    c.err.textContent = t('copyfail'); c.err.classList.add('on');
    setTimeout(() => c.err.classList.remove('on'), 3500);
  }
}

// ---- toolbar
function setHide(v) {
  state.hide = v;
  const b = $('#hide'); b.setAttribute('aria-pressed', String(v)); b.textContent = t(v ? 'show' : 'hide');
  cells.forEach(paint);
  mig.rows.forEach(paintRow);
}
function setOld(v) {
  state.old = v;
  const b = $('#oldtoggle'); b.setAttribute('aria-pressed', String(v)); b.textContent = t(v ? 'old.off' : 'old.on');
  cells.forEach((c) => c.old.classList.toggle('on', v && !document.hidden && !!c.parsed));
}
function clearAll() {
  cells.slice().reverse().forEach((c) => { if (c.idx === 1) removeB(); else wipeCell(c); });
  $('#chk-in').value = ''; $('#chk-res').textContent = '';
  setOld(false);
  clearTimeout(shortTimer);
  closePair(); stopCam(); hideMk(); clearMig();
  $('#qr-res').textContent = '';
}
function addB() {
  if (cells.length >= 2) return;
  makeCell(1); applyLang(lang()); $('#add').hidden = true;
  cells[1].input.focus();
}
$('#add').addEventListener('click', addB);
$('#hide').addEventListener('click', () => setHide(!state.hide));
$('#oldtoggle').addEventListener('click', () => setOld(!state.old));
$('#clear').addEventListener('click', clearAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) { setOld(false); stopCam(); hideMk(); hideRowQrs(); } });

// ---- check a code
$('#chk-btn').addEventListener('click', async () => {
  const res = $('#chk-res');
  const c = cells[Number($('#chk-which').value) || 0] || cells[0];
  if (!c.parsed) { res.textContent = t('chk.need'); return; }
  if (c.parsed.kind === 'hotp') { res.textContent = t('chk.hotp'); return; }
  const steam = c.parsed.kind === 'steam';
  const v = $('#chk-in').value.trim().toUpperCase();
  if (!(steam ? /^[2-9BCDFGHJKMNPQRTVWXY]{5}$/ : /^\d{6,8}$/).test(v)) { res.textContent = t('chk.bad'); return; }
  const p = c.parsed;
  const m = await C.match(p.secret, v, { t: now(), period: p.period, algo: p.algo, kind: p.kind });
  if (!m) res.textContent = t('chk.none');
  else if (m.offset === 0) res.textContent = t('chk.0');
  else if (m.offset < 0) res.textContent = t('chk.m', { n: -m.offset, s: -m.seconds });
  else res.textContent = t('chk.p1', { n: m.offset, s: m.seconds });
});
$('#chk-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#chk-btn').click(); });

// ---- clock skew
async function checkClock() {
  const box = $('#clock');
  try {
    const t0 = Date.now();
    const r = await fetch('/time', { cache: 'no-store', credentials: 'omit' });
    const t1 = Date.now();
    const server = Number(await r.text());
    if (!r.ok || !Number.isFinite(server)) throw new Error('bad');
    state.timeOffset = server - (t0 + t1) / 2;
    state.skew = Math.abs(state.timeOffset) / 1000;
  } catch { state.skew = null; }
  renderClock();
}
function renderClock() {
  const box = $('#clock'), btn = $('#usetime');
  box.className = 'status';
  btn.hidden = true;
  if (state.skew == null) { box.textContent = t('clock.none'); return; }
  const s = Math.round(state.skew);
  if (state.skew > 15) { box.classList.add('bad'); box.textContent = t('clock.bad', { s }); }
  else if (state.skew > 5) { box.classList.add('warn'); box.textContent = t('clock.warn', { s }); }
  else { box.classList.add('ok'); box.textContent = t('clock.ok', { s }); }
  if (state.skew > 5) {
    btn.hidden = false; btn.textContent = t(state.useServer ? 'clock.using' : 'clock.use'); btn.setAttribute('aria-pressed', String(state.useServer));
  }
}
$('#usetime').addEventListener('click', () => { state.useServer = !state.useServer; renderClock(); cells.forEach((c) => refresh(c, true)); });
window.addEventListener('online', checkClock);

// ---- shortcuts (not while typing: C N H D 2 are valid Base32 characters). Esc works everywhere.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { clearAll(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
  const k = e.key.toLowerCase();
  const first = cells.find((c) => c.parsed);
  if (k === 'c' && first) copy(first, 0);
  else if (k === 'n' && first) copy(first, 1);
  else if (k === 'h') setHide(!state.hide);
  else if (k === 'd') setOld(!state.old);
  else if (k === '2') addB();
});

// ---- two consecutive codes (beta): code N and N+1, anchored when started
const pair = { p: null, anchor: 0, period: 30, c1: '', c2: '' };
function setPairBtn(on) { $('#pairbtn').setAttribute('aria-pressed', String(on)); }
function closePair() {
  pair.p = null; pair.c1 = ''; pair.c2 = '';
  $('#paircard').hidden = true; setPairBtn(false);
  $('#pair-1').textContent = ''; $('#pair-2').textContent = ''; $('#pair-msg').textContent = '';
}
async function pairStart() {
  $('#paircard').hidden = false; setPairBtn(true);
  const c = cells.find((x) => x.parsed && x.parsed.kind === 'totp');
  if (!c) {
    pair.p = null; $('#pair-1').textContent = ''; $('#pair-2').textContent = '';
    $('#pair-msg').textContent = cells.some((x) => x.parsed) ? t('pair.na') : t('pair.need');
    return;
  }
  const p = c.parsed, step = C.stepOf(now(), p.period);
  const [a, b] = await C.pair(p.secret, { t: step * p.period * 1000, period: p.period, digits: p.digits, algo: p.algo });
  if (c.parsed !== p) return;
  Object.assign(pair, { p, anchor: step, period: p.period, c1: a, c2: b });
  renderPair();
}
function renderPair() {
  if (!pair.p) return;
  const ns = C.stepOf(now(), pair.period), mask = (x) => (state.hide ? '••• •••' : fmt(x));
  $('#pair-1').textContent = mask(pair.c1);
  if ($('#pair-wait').checked && ns < pair.anchor + 1) {
    const s = Math.ceil((pair.anchor + 1) * pair.period - now() / 1000);
    $('#pair-2').textContent = '— — —';
    $('#pair-msg').textContent = t('pair.c2') + ' ' + t('pair.in', { s });
  } else {
    $('#pair-2').textContent = mask(pair.c2);
    $('#pair-msg').textContent = ns > pair.anchor + 1 ? t('pair.late') : '';
  }
}
async function copyPair(which, btn) {
  const wait = $('#pair-wait').checked && C.stepOf(now(), pair.period) < pair.anchor + 1;
  const text = which === 1 ? pair.c1 : pair.c2;
  if (!pair.p || !text || (which === 2 && wait)) return;
  try { await navigator.clipboard.writeText(text); btn.textContent = t('copied'); setTimeout(() => { btn.textContent = t('copy'); }, 1500); } catch { $('#pair-msg').textContent = t('copyfail'); }
}
$('#pairbtn').addEventListener('click', () => { if ($('#paircard').hidden) pairStart(); else closePair(); });
$('#pair-new').addEventListener('click', pairStart);
$('#pair-close').addEventListener('click', closePair);
$('#pair-wait').addEventListener('change', renderPair);
$('#pair-copy-1').addEventListener('click', (e) => copyPair(1, e.currentTarget));
$('#pair-copy-2').addEventListener('click', (e) => copyPair(2, e.currentTarget));

// ---- QR: read from image / paste / drop / camera (all inside this tab), and make one from a secret
const qrRes = $('#qr-res');
async function decodeCanvas(canvas) {
  if ('BarcodeDetector' in window) {
    try { const r = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(canvas); if (r.length) return r[0].rawValue; } catch { /* fall back to the built-in decoder */ }
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return qrDecode(ctx.getImageData(0, 0, canvas.width, canvas.height));
}
async function decodeSource(src, w, h) {
  for (const scale of [1, 0.5]) {
    const k = Math.min(1, 1600 / Math.max(w, h)) * scale;
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    cv.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, cv.width, cv.height);
    const r = await decodeCanvas(cv);
    if (r) return r;
  }
  return null;
}
function loadScanned(text) {
  const raw = String(text).trim();
  if (!/^otpauth(-migration)?:/i.test(raw)) { qrRes.textContent = t('qr.notlink'); return; }
  if (/^otpauth-migration:/i.test(raw)) { qrRes.textContent = ''; addMigration(raw, qrRes); return; }
  let c = cells.find((x) => !x.input.value.trim());
  if (!c) { if (cells.length < 2) { addB(); c = cells[1]; } else c = cells[0]; }
  c.input.value = raw;
  onInput(c);
  qrRes.textContent = t('qr.ok', { n: t(c.idx === 0 ? 'cell.a' : 'cell.b') });
}
async function handleImage(file) {
  qrRes.textContent = t('qr.scanning');
  let bm = null, text = null;
  try { bm = await createImageBitmap(file); text = await decodeSource(bm, bm.width, bm.height); } catch { text = null; }
  if (bm && bm.close) bm.close();
  if (!text) { qrRes.textContent = t('qr.none'); return; }
  loadScanned(text);
}
$('#qr-file-btn').addEventListener('click', () => $('#qr-file').click());
$('#qr-file').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) handleImage(f); });
document.addEventListener('paste', (e) => {
  const it = [...((e.clipboardData && e.clipboardData.items) || [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'));
  if (!it) return;
  e.preventDefault(); handleImage(it.getAsFile());
});
document.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  const f = e.dataTransfer && [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
  if (!f) return;
  e.preventDefault(); handleImage(f);
});

const cam = { stream: null, timer: 0, busy: false, last: '' };
async function startCam() {
  if (cam.stream) return;
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
  } catch { qrRes.textContent = t('qr.camerr'); return; }
  const v = $('#qr-video');
  v.srcObject = cam.stream; v.hidden = false;
  await v.play().catch(() => {});
  $('#qr-stop').hidden = false; qrRes.textContent = t('qr.scanning');
  const cv = document.createElement('canvas');
  cam.timer = setInterval(async () => {
    if (cam.busy || !v.videoWidth) return;
    cam.busy = true;
    try {
      const k = Math.min(1, 1024 / v.videoWidth);
      cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k);
      cv.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0, cv.width, cv.height);
      const text = await decodeCanvas(cv);
      if (text && /^\s*otpauth-migration:/i.test(text)) {
        if (text !== cam.last) { cam.last = text; addMigration(text.trim(), qrRes); if (!MG.missing(mig.batch).length) stopCam(); } // more parts may follow: keep looking
      } else if (text) { stopCam(); loadScanned(text); }
    } finally { cam.busy = false; }
  }, 300);
}
function stopCam() {
  clearInterval(cam.timer); cam.timer = 0; cam.last = '';
  if (cam.stream) { cam.stream.getTracks().forEach((tr) => tr.stop()); cam.stream = null; }
  const v = $('#qr-video'); v.srcObject = null; v.hidden = true; $('#qr-stop').hidden = true;
}
$('#qr-cam').addEventListener('click', startCam);
$('#qr-stop').addEventListener('click', () => { stopCam(); qrRes.textContent = ''; });

// ---- import from an authenticator (Google Authenticator export, one or several QR parts)
const mig = { batch: MG.newBatch(), rows: [], ctr: new Map() };
function addMigration(raw, errEl) {
  let fresh;
  try { fresh = MG.addPart(mig.batch, MG.parseMigration(raw)); } catch (e) {
    if (errEl) { errEl.textContent = errText(e); if (errEl.classList.contains('err')) errEl.classList.add('on'); }
    return false;
  }
  renderMig(fresh);
  return true;
}
function renderMig(fresh) {
  const b = mig.batch, accts = MG.accountsOf(b), miss = MG.missing(b);
  $('#migcard').hidden = false;
  let msg;
  if (b.size > 1) msg = miss.length ? t('mig.part', { have: b.parts.size, size: b.size }) + ' ' + t('mig.missing', { list: miss.join(', ') }) : t('mig.done', { size: b.size, n: accts.length });
  else msg = t('mig.single', { n: accts.length });
  $('#mig-status').textContent = (fresh ? '' : t('mig.same') + ' ') + msg;
  const ul = $('#mig-list'); ul.textContent = '';
  mig.rows = accts.map((a) => makeRow(a, ul));
  mig.rows.forEach(updateRow);
}
function makeRow(a, ul) {
  const li = document.createElement('li'); li.className = 'migrow';
  const nm = document.createElement('div'); nm.className = 'migname';
  const b = document.createElement('b'); b.textContent = a.issuer || a.name || t('mig.noname');
  const sp = document.createElement('span'); sp.textContent = a.issuer ? a.name : '';
  nm.append(b, sp);
  const act = document.createElement('div'); act.className = 'migact';
  const code = document.createElement('span'); code.className = 'migcode';
  const cp = document.createElement('button'); cp.type = 'button'; cp.className = 'btn alt sm'; cp.textContent = t('copy');
  const qb = document.createElement('button'); qb.type = 'button'; qb.className = 'btn alt sm'; qb.textContent = t('mig.showqr');
  act.append(code, cp);
  const r = { a, li, code, step: -1, text: '', qb, qr: null, note: null, ctr: mig.ctr.has(a) ? mig.ctr.get(a) : a.counter };
  if (a.kind === 'hotp') {
    const nx = document.createElement('button'); nx.type = 'button'; nx.className = 'btn alt sm'; nx.textContent = t('mig.next');
    nx.addEventListener('click', () => { r.ctr += 1; mig.ctr.set(a, r.ctr); updateRow(r); });
    act.append(nx);
    r.note = sp;
  }
  act.append(qb);
  li.append(nm, act);
  cp.addEventListener('click', async () => {
    if (!r.text) return;
    try { await navigator.clipboard.writeText(r.text); cp.textContent = t('copied'); setTimeout(() => { cp.textContent = t('copy'); }, 1500); } catch { $('#mig-status').textContent = t('copyfail'); }
  });
  qb.addEventListener('click', () => toggleRowQr(r));
  ul.appendChild(li);
  return r;
}
async function updateRow(r) {
  const a = r.a, tt = now();
  r.step = a.kind === 'hotp' ? -1 : C.stepOf(tt, a.period);
  const text = a.kind === 'hotp'
    ? await C.hotpCode(a.secret, r.ctr, { digits: a.digits, algo: a.algo })
    : await C.code(a.secret, { t: tt, period: a.period, digits: a.digits, algo: a.algo });
  if (!mig.rows.includes(r)) return;
  r.text = text; paintRow(r);
  if (r.note) r.note.textContent = (a.issuer ? a.name + ' · ' : '') + 'HOTP · ' + t('mig.ctr', { n: r.ctr });
}
function paintRow(r) { r.code.textContent = state.hide ? '••• •••' : fmt(r.text); }
async function toggleRowQr(r) {
  if (r.qr) { r.qr.remove(); r.qr = null; r.qb.textContent = t('mig.showqr'); return; }
  let svg;
  try { const Q = await import('./qr.js'); svg = Q.toSvg(Q.encode(MG.otpauthUri(r.a)), { px: 6 }); } catch { $('#mig-status').textContent = t('mk.long'); return; }
  const wrap = document.createElement('div'); wrap.className = 'migqr';
  const box = document.createElement('div'); box.className = 'mkqr blur'; box.tabIndex = 0; box.setAttribute('role', 'button');
  box.innerHTML = svg;
  const flip = () => box.classList.toggle('blur');
  box.addEventListener('click', flip);
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  const warn = document.createElement('p'); warn.className = 'note warnnote'; warn.textContent = t('mig.qrwarn');
  wrap.append(box, warn);
  r.li.appendChild(wrap); r.qr = wrap; r.qb.textContent = t('mig.hideqr');
}
function hideRowQrs() { for (const r of mig.rows) if (r.qr) { r.qr.remove(); r.qr = null; r.qb.textContent = t('mig.showqr'); } }
function clearMig() {
  mig.batch = MG.newBatch(); mig.rows = []; mig.ctr = new Map();
  $('#mig-list').textContent = ''; $('#mig-status').textContent = ''; $('#migcard').hidden = true;
}
const FILES = { otpauth: ['go2fa-otpauth.txt', 'text/plain'], aegis: ['go2fa-aegis.json', 'application/json'], bitwarden: ['go2fa-bitwarden.json', 'application/json'], '2fas': ['go2fa-2fas.json', 'application/json'], ente: ['go2fa-ente.txt', 'text/plain'] };
function download(fmt) {
  const accts = MG.accountsOf(mig.batch);
  if (!accts.length || !FILES[fmt]) return;
  const [name, type] = FILES[fmt];
  const url = URL.createObjectURL(new Blob([MG.FORMATS[fmt](accts)], { type: type + ';charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
document.querySelectorAll('#migcard [data-fmt]').forEach((b) => b.addEventListener('click', () => download(b.dataset.fmt)));
$('#mig-clear').addEventListener('click', clearMig);

function otpauthFor(p) {
  const label = encodeURIComponent(p.label || 'go2fa');
  const secret = C.base32Encode(p.secret);
  if (p.kind === 'steam') return `otpauth://steam/${label}?secret=${secret}&issuer=Steam`;
  if (p.kind === 'hotp') return `otpauth://hotp/${label}?secret=${secret}&counter=${p.counter}`;
  return `otpauth://totp/${label}?secret=${secret}`;
}
function hideMk() { $('#mk-box').hidden = true; $('#mk-svg').textContent = ''; }
$('#mk-btn').addEventListener('click', async () => {
  const c = cells[0], v = c.input.value.trim();
  if (!v) { qrRes.textContent = t('mk.need'); return; }
  let uri;
  try {
    const p = C.parseInput(v, { kind: c.kindSel.value, counter: c.ctrIn.value });
    uri = /^otpauth:/i.test(v) ? v : otpauthFor(p);
  } catch (e) { qrRes.textContent = errText(e); return; }
  try {
    const Q = await import('./qr.js');
    $('#mk-svg').innerHTML = Q.toSvg(Q.encode(uri), { px: 6 });
  } catch { qrRes.textContent = t('mk.long'); return; }
  qrRes.textContent = '';
  $('#mk-svg').classList.add('blur'); $('#mk-box').hidden = false;
});
const revealMk = () => $('#mk-svg').classList.toggle('blur');
$('#mk-svg').addEventListener('click', revealMk);
$('#mk-svg').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); revealMk(); } });
$('#mk-hide').addEventListener('click', hideMk);

// ---- offline / update
function setupSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) $('#banner').classList.add('on'); });
    });
  }).catch(() => {});
  navigator.serviceWorker.ready.then(() => $('#offline').classList.add('on')).catch(() => {});
  $('#reload').addEventListener('click', () => location.reload());
}

// ---- boot
document.addEventListener('langchange', () => {
  renderNames();
  $('#hide').textContent = t(state.hide ? 'show' : 'hide');
  $('#oldtoggle').textContent = t(state.old ? 'old.off' : 'old.on');
  renderClock();
  if (!$('#migcard').hidden) renderMig(true);
});
makeCell(0);
initLang();
initTheme();
cells[0].input.focus();
checkClock();
setupSW();
setInterval(tick, 250);
