// Theme standard: Auto (follows the system) -> Light -> Dark -> Auto. The choice lasts for this visit only; nothing is stored.
import { t } from './i18n.js';
const mq = matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;
const ORDER = ['auto', 'light', 'dark'];
const COLORS = { light: '#FAF8F5', dark: '#16181C' };
let mode = 'auto';

function metas() {
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    if (!m.dataset.m) m.dataset.m = m.getAttribute('media') || '';
    if (mode === 'auto') { if (m.dataset.m) m.setAttribute('media', m.dataset.m); m.content = /dark/.test(m.dataset.m) ? COLORS.dark : COLORS.light; }
    else { m.removeAttribute('media'); m.content = COLORS[mode]; }
  }
}
function paint() {
  const btn = document.getElementById('theme-switch');
  if (!btn) return;
  btn.textContent = t('theme.' + mode);
  btn.setAttribute('aria-label', t('theme.label') + t('theme.' + mode));
}
function set(m) {
  mode = m;
  if (m === 'auto') root.removeAttribute('data-theme'); else root.dataset.theme = m;
  metas(); paint();
}
export function initTheme() {
  const btn = document.getElementById('theme-switch');
  if (btn) btn.addEventListener('click', () => set(ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length]));
  document.addEventListener('langchange', paint);
  paint();
}
