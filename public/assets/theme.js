// Light/dark: follows the system by default; the button overrides for this visit only (nothing is stored).
import { t } from './i18n.js';
const mq = matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;
const eff = () => root.dataset.theme || (mq.matches ? 'dark' : 'light');
const COLORS = { light: '#FAF8F5', dark: '#16181C' };

function paint() {
  const btn = document.getElementById('theme-switch');
  if (btn) {
    const toDark = eff() === 'light';
    btn.textContent = t(toDark ? 'theme.dark' : 'theme.light');
    btn.setAttribute('aria-label', t(toDark ? 'theme.to_dark' : 'theme.to_light'));
  }
}
function setMeta() {
  if (!root.dataset.theme) return; // no override: the media-based <meta> tags already follow the system
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) { m.removeAttribute('media'); m.content = COLORS[eff()]; }
}
export function initTheme() {
  const btn = document.getElementById('theme-switch');
  if (btn) btn.addEventListener('click', () => { root.dataset.theme = eff() === 'dark' ? 'light' : 'dark'; setMeta(); paint(); });
  mq.addEventListener('change', paint);
  document.addEventListener('langchange', paint);
  paint();
}
