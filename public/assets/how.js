// /how-it-works: the real TOTP algorithm on a public demo secret, live. Nothing is stored or sent.
import './page.js';
import { t } from './i18n.js';
import * as C from './core.js';

const DEMO = new TextEncoder().encode('12345678901234567890'); // RFC 4226 / 6238 test secret (public)
const $ = (s) => document.querySelector(s);
let last = null;

function marked(el, hex, from, len) {
  el.textContent = '';
  const a = hex.slice(0, from), b = hex.slice(from, from + len), c = hex.slice(from + len);
  el.append(a);
  const m = document.createElement('mark'); m.textContent = b; el.append(m, c);
}
function paint(tr, now) {
  const sec = Math.floor(now / 1000);
  $('#hw-t').textContent = String(sec);
  $('#hw-c').textContent = tr.counter + '  =  floor(' + sec + ' / 30)';
  $('#hw-chex').textContent = tr.counterHex;
  $('#hw-mac').textContent = tr.mac;
  marked($('#hw-mac'), tr.mac, tr.offset * 2, 8);
  $('#hw-s4').textContent = t('hw.s4.p', { off: tr.offset > 9 ? tr.offset.toString(16) + ' = ' + tr.offset : String(tr.offset) });
  $('#hw-win').textContent = tr.window;
  $('#hw-bin').textContent = `0x${tr.window} & 0x7fffffff = 0x${tr.binHex} = ${tr.bin}`;
  $('#hw-mod').textContent = `${tr.bin} mod 1000000 = ${tr.bin % 1000000}`;
  $('#hw-code').textContent = tr.code;
  $('#hw-left').textContent = t('hw.left', { s: 30 - (sec % 30) });
}
async function tick() {
  const now = Date.now();
  last = await C.trace(DEMO, { t: now });
  paint(last, now);
}
document.addEventListener('langchange', () => { if (last) paint(last, Date.now()); });
setInterval(() => { if (!document.hidden) tick(); }, 1000);
tick();
