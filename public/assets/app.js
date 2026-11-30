import * as C from './core.js';
import { initLang, applyLang, t, lang } from './i18n.js';
import { initTheme } from './theme.js';

const $ = (s, r = document) => r.querySelector(s);
const tpl = $('#cell');
const cellsEl = $('#cells');
const cells = [];
const state = { hide: false, old: false, timeOffset: 0, useServer: false, skew: null, wipeTimer: 0 };
const now = () => Date.now() + (state.useServer ? state.timeOffset : 0);
const fmt = (c) => (c.length === 8 ? c.slice(0, 4) + ' ' + c.slice(4) : c.slice(0, 3) + ' ' + c.slice(3));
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
  };
  c.input.addEventListener('input', () => onInput(c));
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

async function onInput(c) {
  const v = c.input.value;
  const gen = ++c.gen;
  c.err.classList.remove('on');
  if (!v.trim()) { c.parsed = null; c.step = -1; c.codes.classList.remove('on'); return; }
  try {
    c.parsed = C.parseInput(v);
  } catch (e) {
    c.parsed = null; c.step = -1; c.codes.classList.remove('on');
    if (e && e.code === 'EMPTY') return;
    // typing a long secret: stay quiet on "too short" until the user pauses
    if (e && e.code === 'TOO_SHORT') { scheduleShort(c, e); return; }
    c.err.textContent = errText(e); c.err.classList.add('on');
    return;
  }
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
  const tt = now();
  const step = C.stepOf(tt, p.period);
  if (!force && step === c.step) return;
  const win = await C.window(p.secret, -3, 1, { t: tt, period: p.period, digits: p.digits, algo: p.algo });
  if (gen !== c.gen || c.parsed !== p) return; // input changed meanwhile
  c.step = step; c.win = win;
  paint(c);
}
function paint(c) {
  if (!c.win.length) return;
  const by = (o) => c.win.find((w) => w.offset === o).code;
  c.codes.classList.add('on');
  c.codes.classList.toggle('masked', state.hide);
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
    if (!p) continue;
    const secs = p.period - ((tt / 1000) % p.period);
    c.left.textContent = Math.ceil(secs) + ' ' + t('secs');
    c.fg.setAttribute('stroke-dashoffset', String((1 - secs / p.period) * RING));
    c.timer.classList.toggle('low', secs <= 5);
    if (C.stepOf(tt, p.period) !== c.step) refresh(c, false);
  }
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
document.addEventListener('visibilitychange', () => { if (document.hidden) setOld(false); });

// ---- check a code
$('#chk-btn').addEventListener('click', async () => {
  const res = $('#chk-res');
  const c = cells[Number($('#chk-which').value) || 0] || cells[0];
  if (!c.parsed) { res.textContent = t('chk.need'); return; }
  const v = $('#chk-in').value.trim();
  if (!/^\d{6,8}$/.test(v)) { res.textContent = t('chk.bad'); return; }
  const p = c.parsed;
  const m = await C.match(p.secret, v, { t: now(), period: p.period, algo: p.algo });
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
});
makeCell(0);
initLang();
initTheme();
cells[0].input.focus();
checkClock();
setupSW();
setInterval(tick, 250);
