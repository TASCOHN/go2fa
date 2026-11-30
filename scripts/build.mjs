// node scripts/build.mjs — copies the core into public/, generates secondary pages and sw.js (hash of shipped files).
import { readFileSync, writeFileSync, copyFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
for (const f of ['core.js', 'qr.js', 'qrdecode.js', 'qrtable.js', 'migrate.js']) copyFileSync(join(root, 'src', f), join(pub, 'assets', f));

const ORIGIN = 'https://go2fa.app';
const seoTags = (p) => `<link rel="canonical" href="${ORIGIN}${p}">
<link rel="alternate" hreflang="en" href="${ORIGIN}${p}">
<link rel="alternate" hreflang="vi" href="${ORIGIN}${p}?lang=vi">
<link rel="alternate" hreflang="x-default" href="${ORIGIN}${p}">
`;
const head = (titleKey, descKey, path) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>__TITLE__</title>
<meta name="description" content="__DESC__">
<meta name="theme-color" content="#FAF8F5" media="(prefers-color-scheme: light)" data-m="(prefers-color-scheme: light)">
<meta name="theme-color" content="#16181C" media="(prefers-color-scheme: dark)" data-m="(prefers-color-scheme: dark)">
<meta name="referrer" content="no-referrer">${path === '/404' ? '\n<meta name="robots" content="noindex">' : ''}
${path === '/404' ? '' : seoTags(path)}<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="stylesheet" href="/assets/style.css">
</head>
<body data-title="${titleKey}" data-desc="${descKey}">
<a class="skip" href="#main" data-i18n="skip">Skip to content</a>
<header class="top"><div class="wrap">
  <a class="brand" href="/"><img src="/assets/icon.svg" width="28" height="28" alt=""> go2fa</a>
  <nav class="top" aria-label="Main">
    <a data-int="/why" href="/why" data-i18n="nav.why"${path === '/why' ? ' aria-current="page"' : ''}>Why trust it</a>
    <a data-int="/privacy" href="/privacy" data-i18n="nav.privacy"${path === '/privacy' ? ' aria-current="page"' : ''}>Privacy</a>
    <a data-int="/about" href="/about" data-i18n="nav.about"${path === '/about' ? ' aria-current="page"' : ''}>About</a>
    <button type="button" class="linkbtn" id="theme-switch">Auto</button>
    <button type="button" class="linkbtn" id="lang-switch" lang="vi">Tiếng Việt</button>
  </nav>
</div></header>
<main id="main"><div class="wrap">
`;
const foot = `</div></main>
<footer><div class="wrap">
  <div><span data-i18n="foot.house">Same house as</span> <a href="https://keyatlas.vngroundtruth.com" rel="noopener">Key Atlas</a> · MIT · <span data-i18n="foot.own">For your own accounts only.</span></div>
  <div><a data-int="/" href="/">go2fa</a> · <a data-int="/why" href="/why" data-i18n="nav.why">Why trust it</a> · <a data-int="/privacy" href="/privacy" data-i18n="nav.privacy">Privacy</a> · <a data-int="/about" href="/about" data-i18n="nav.about">About</a></div>
</div></footer>
<script type="module" src="/assets/page.js"></script>
</body>
</html>
`;

// English default text comes from i18n.js so HTML and dictionary cannot drift.
const { S } = await import(new URL('file://' + join(pub, 'assets/i18n.js').replace(/\\/g, '/')).href);
const en = S.en;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const el = (tag, key, attrs = '') => `<${tag}${attrs ? ' ' + attrs : ''} data-i18n="${key}">${esc(en[key])}</${tag}>`;

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

const pages = {
  why: ['why.title', 'why.desc', '/why', [
    el('h1', 'why.h1'), el('p', 'why.p1', 'class="lead"'),
    el('h2', 'why.h2a'), el('p', 'why.a'),
    `<h2 id="verify" data-i18n="why.h2b">${esc(en['why.h2b'])}</h2>`,
    `<ol class="steps">${['b1', 'b2', 'b3', 'b4'].map((k) => el('li', 'why.' + k)).join('')}</ol>`,
    el('h2', 'why.h2c'), el('p', 'why.c'), `<pre class="csp">Content-Security-Policy: ${CSP}\nReferrer-Policy: no-referrer\nX-Content-Type-Options: nosniff</pre>`,
    el('h2', 'why.h2d'), el('p', 'why.d'), '<p><a href="https://github.com/TASCOHN/go2fa" rel="noopener">github.com/TASCOHN/go2fa</a> · <a href="https://github.com/TASCOHN/go2fa/blob/main/src/core.js" rel="noopener">src/core.js</a></p>',
    el('h2', 'why.h2e'), el('p', 'why.e'),
  ]],
  privacy: ['priv.title', 'priv.desc', '/privacy', [
    el('h1', 'priv.h1'), ...['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'].map((k) => el('p', 'priv.' + k)),
  ]],
  about: ['about.title', 'about.desc', '/about', [
    el('h1', 'about.h1'), el('p', 'about.p1'),
    `<p><span data-i18n="about.p2">${esc(en['about.p2'])}</span> <a href="https://keyatlas.vngroundtruth.com" rel="noopener">Key Atlas</a>.</p>`,
    el('p', 'about.p3'), el('h2', 'about.h2'),
    `<ul class="plain">${['n1', 'n2', 'n3', 'n4'].map((k) => el('li', 'about.' + k)).join('')}</ul>`,
    el('p', 'about.p4'),
    el('p', 'about.dev'),
    `<p><span data-i18n="about.contact">${esc(en['about.contact'])}</span> <a href="mailto:hello@go2fa.app">hello@go2fa.app</a></p>`,
  ]],
  migrate: ['mg.title', 'mg.desc', '/migrate', [
    el('h1', 'mg.h1'), el('p', 'mg.p1', 'class="lead"'),
    el('h2', 'mg.h2a'), `<ol class="steps">${['s1', 's2', 's3', 's4'].map((k) => el('li', 'mg.' + k)).join('')}</ol>`,
    el('h2', 'mg.h2b'), `<ul class="plain">${['b1', 'b2', 'b3'].map((k) => el('li', 'mg.' + k)).join('')}</ul>`,
    el('h2', 'mg.h2c'), `<ul class="plain">${['c1', 'c2', 'c3', 'c4', 'c5'].map((k) => el('li', 'mg.' + k)).join('')}</ul>`,
    el('p', 'mg.note', 'class="small muted"'),
    el('h2', 'mg.h2d'), el('p', 'mg.d'),
    `<p><a class="btn" data-int="/" href="/" data-i18n="mg.cta">${esc(en['mg.cta'])}</a></p>`,
  ]],
  404: ['nf.title', 'nf.title', '/404', [
    el('h1', 'nf.h1'), el('p', 'nf.p'), `<p><a data-int="/" href="/" data-i18n="nf.home">${esc(en['nf.home'])}</a></p>`,
  ]],
};
for (const [name, [tk, dk, path, body]] of Object.entries(pages)) {
  const html = head(tk, dk, path).replace('__TITLE__', esc(en[tk])).replace('__DESC__', esc(en[dk])) + body.join('\n') + '\n' + foot;
  writeFileSync(join(pub, name + '.html'), html);
}

// sw.js: cache-first for shipped files; /time is never cached.
const list = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else list.push(p);
  }
})(pub);
const skip = new Set(['sw.js', '_headers', '_redirects', '404.html']);
const files = list.filter((p) => !skip.has(p.slice(pub.length + 1).replace(/\\/g, '/')));
const h = createHash('sha256');
for (const f of files.sort()) { h.update(f.slice(pub.length)); h.update(readFileSync(f)); }
const ver = h.digest('hex').slice(0, 10);
const urls = ['/', '/why', '/privacy', '/about', '/migrate', ...files
  .map((p) => p.slice(pub.length).replace(/\\/g, '/'))
  .filter((u) => u.startsWith('/assets/') || u === '/manifest.webmanifest')];
const sw = readFileSync(join(root, 'src/sw.js'), 'utf8').replace('__VERSION__', ver).replace('__URLS__', JSON.stringify(urls));
writeFileSync(join(pub, 'sw.js'), sw);
console.log('build ok · sw version', ver, '·', urls.length, 'precached urls');
