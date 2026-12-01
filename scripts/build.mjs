// node scripts/build.mjs — copies the core into public/, generates secondary pages and sw.js (hash of shipped files).
import { readFileSync, writeFileSync, copyFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
for (const f of ['core.js', 'qr.js', 'qrdecode.js', 'qrtable.js', 'migrate.js', 'devtools.js', 'selftest.js']) copyFileSync(join(root, 'src', f), join(pub, 'assets', f));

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
  <div><a data-int="/" href="/">go2fa</a> · <a data-int="/why" href="/why" data-i18n="nav.why">Why trust it</a> · <a data-int="/privacy" href="/privacy" data-i18n="nav.privacy">Privacy</a> · <a data-int="/about" href="/about" data-i18n="nav.about">About</a> · <a data-int="/dev" href="/dev" data-i18n="nav.dev">Developers</a> · <a data-int="/how-it-works" href="/how-it-works" data-i18n="nav.how">How it works</a></div>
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
  dev: ['dev.title', 'dev.desc', '/dev', [
    el('h1', 'dev.h1'), el('p', 'dev.p1', 'class="lead"'),
    `<section class="card"><h2 data-i18n="dev.h2a">${esc(en['dev.h2a'])}</h2>
<label class="lbl" for="dv-secret" data-i18n="dev.secret">${esc(en['dev.secret'])}</label>
<input type="text" id="dv-secret" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="200" placeholder="GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ">
<div class="dvgrid">
<div id="dv-when-box"><label class="lbl" for="dv-when" data-i18n="dev.when">${esc(en['dev.when'])}</label><div class="row"><input type="text" id="dv-when" autocomplete="off" spellcheck="false" maxlength="40" data-i18n-ph="dev.when.ph" placeholder="${esc(en['dev.when.ph'])}"><button type="button" class="btn alt sm" id="dv-now" data-i18n="dev.now">${esc(en['dev.now'])}</button></div></div>
<div id="dv-counter-box" hidden><label class="lbl" for="dv-counter" data-i18n="dev.counter">${esc(en['dev.counter'])}</label><input type="text" id="dv-counter" inputmode="numeric" autocomplete="off" maxlength="20" value="0"></div>
<div><label class="lbl" for="dv-kind" data-i18n="dev.kind">${esc(en['dev.kind'])}</label><select id="dv-kind"><option value="totp" data-i18n="dev.k.totp">${esc(en['dev.k.totp'])}</option><option value="hotp" data-i18n="dev.k.hotp">${esc(en['dev.k.hotp'])}</option><option value="steam" data-i18n="dev.k.steam">${esc(en['dev.k.steam'])}</option></select></div>
<div><label class="lbl" for="dv-algo" data-i18n="dev.algo">${esc(en['dev.algo'])}</label><select id="dv-algo"><option>SHA1</option><option>SHA256</option><option>SHA512</option></select></div>
<div><label class="lbl" for="dv-digits" data-i18n="dev.digits">${esc(en['dev.digits'])}</label><select id="dv-digits"><option>6</option><option>7</option><option>8</option></select></div>
<div><label class="lbl" for="dv-period" data-i18n="dev.period">${esc(en['dev.period'])}</label><input type="text" id="dv-period" inputmode="numeric" autocomplete="off" maxlength="4" value="30"></div>
</div>
<p class="err" id="dv-err" role="alert"></p>
<div id="dv-out" aria-live="polite"><p class="small muted" data-i18n="dev.need">${esc(en['dev.need'])}</p></div>
<p class="small muted" data-i18n="dev.note">${esc(en['dev.note'])}</p></section>`,
    `<section class="card"><h2 data-i18n="dev.h2b">${esc(en['dev.h2b'])}</h2><p class="small" data-i18n="dev.st.p">${esc(en['dev.st.p'])}</p>
<button type="button" class="btn" id="dv-st" data-i18n="dev.st.btn">${esc(en['dev.st.btn'])}</button><pre class="csp" id="dv-st-out" aria-live="polite"></pre></section>`,
    `<section class="card"><h2 data-i18n="dev.h2c">${esc(en['dev.h2c'])}</h2><p class="small" data-i18n="dev.g.p">${esc(en['dev.g.p'])}</p>
<div class="dvgrid"><div><label class="lbl" for="dv-issuer" data-i18n="dev.g.issuer">${esc(en['dev.g.issuer'])}</label><input type="text" id="dv-issuer" autocomplete="off" maxlength="64" value="Example"></div>
<div><label class="lbl" for="dv-account" data-i18n="dev.g.account">${esc(en['dev.g.account'])}</label><input type="text" id="dv-account" autocomplete="off" maxlength="64" value="test@example.com"></div></div>
<p><button type="button" class="btn" id="dv-gen" data-i18n="dev.g.btn">${esc(en['dev.g.btn'])}</button></p>
<div id="dv-g-out" hidden>
<dl class="dvout"><dt data-i18n="dev.g.secret">${esc(en['dev.g.secret'])}</dt><dd class="hex" id="dv-g-secret"></dd>
<dt data-i18n="dev.g.uri">${esc(en['dev.g.uri'])}</dt><dd class="hex" id="dv-g-uri"></dd>
<dt data-i18n="dev.g.first">${esc(en['dev.g.first'])}</dt><dd class="big" id="dv-g-code"></dd></dl>
<div class="row"><button type="button" class="btn alt sm" data-copy="#dv-g-secret" data-i18n="copy">${esc(en.copy)}</button><button type="button" class="btn alt sm" data-copy="#dv-g-uri" data-i18n="copy">${esc(en.copy)}</button></div>
<div class="mkqr blur" id="dv-g-qr" tabindex="0" role="button"></div>
<p class="small warnnote" data-i18n="dev.g.qrwarn">${esc(en['dev.g.qrwarn'])}</p></div></section>`,
    `<p><a data-int="/how-it-works" href="/how-it-works" data-i18n="dev.how">${esc(en['dev.how'])}</a> · <a class="btn" data-int="/" href="/" data-i18n="dev.cta">${esc(en['dev.cta'])}</a></p>`,
  ], { ld: 'dev', script: 'dev.js' }],
  'how-it-works': ['hw.title', 'hw.desc', '/how-it-works', [
    el('h1', 'hw.h1'), el('p', 'hw.p1', 'class="lead"'),
    `<p class="small"><span data-i18n="hw.demo">${esc(en['hw.demo'])}</span>: <code>GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ</code></p>`,
    `<section class="card hwstep"><h2 data-i18n="hw.s1.h">${esc(en['hw.s1.h'])}</h2><p class="small" data-i18n="hw.s1.p">${esc(en['hw.s1.p'])}</p>
<dl class="dvout"><dt data-i18n="hw.t">${esc(en['hw.t'])}</dt><dd class="hex" id="hw-t"></dd><dt data-i18n="hw.c">${esc(en['hw.c'])}</dt><dd class="hex" id="hw-c"></dd></dl><p class="small muted" id="hw-left" aria-live="off"></p></section>`,
    `<section class="card hwstep"><h2 data-i18n="hw.s2.h">${esc(en['hw.s2.h'])}</h2><p class="small" data-i18n="hw.s2.p">${esc(en['hw.s2.p'])}</p><p class="hex" id="hw-chex"></p></section>`,
    `<section class="card hwstep"><h2 data-i18n="hw.s3.h">${esc(en['hw.s3.h'])}</h2><p class="small" data-i18n="hw.s3.p">${esc(en['hw.s3.p'])}</p><p class="hex" id="hw-mac"></p></section>`,
    `<section class="card hwstep"><h2 data-i18n="hw.s4.h">${esc(en['hw.s4.h'])}</h2><p class="small" id="hw-s4">${esc(en['hw.s4.p'].replace('{off}', '…'))}</p><p class="hex" id="hw-win"></p><p class="hex" id="hw-bin"></p></section>`,
    `<section class="card hwstep"><h2 data-i18n="hw.s5.h">${esc(en['hw.s5.h'])}</h2><p class="small" data-i18n="hw.s5.p">${esc(en['hw.s5.p'])}</p><p class="hex" id="hw-mod"></p><p class="digits" id="hw-code"></p></section>`,
    el('h2', 'hw.faq.h'),
    ...[1, 2, 3, 4].map((n) => `<h3 data-i18n="hw.q${n}">${esc(en['hw.q' + n])}</h3>\n<p data-i18n="hw.a${n}">${esc(en['hw.a' + n])}</p>`),
    `<p><a class="btn" data-int="/" href="/" data-i18n="hw.cta">${esc(en['hw.cta'])}</a> <a data-int="/dev" href="/dev" data-i18n="hw.dev">${esc(en['hw.dev'])}</a></p>`,
  ], { ld: 'how', script: 'how.js' }],
  404: ['nf.title', 'nf.title', '/404', [
    el('h1', 'nf.h1'), el('p', 'nf.p'), `<p><a data-int="/" href="/" data-i18n="nf.home">${esc(en['nf.home'])}</a></p>`,
  ]],
};
const ldTag = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>\n`;
const LD = {
  dev: () => ({ '@context': 'https://schema.org', '@type': 'WebApplication', name: 'go2fa developer tools', url: ORIGIN + '/dev', applicationCategory: 'DeveloperApplication', operatingSystem: 'Any (web browser)', inLanguage: ['en', 'vi'], isAccessibleForFree: true, license: 'https://opensource.org/licenses/MIT', description: en['dev.desc'] }),
  how: () => ({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Article', headline: en['hw.h1'], description: en['hw.desc'], inLanguage: 'en', datePublished: '2026-12-01', dateModified: '2026-12-01', mainEntityOfPage: ORIGIN + '/how-it-works', author: { '@type': 'Organization', name: 'go2fa', url: ORIGIN + '/' }, publisher: { '@type': 'Organization', name: 'go2fa', url: ORIGIN + '/' } },
      { '@type': 'FAQPage', mainEntity: [1, 2, 3, 4].map((n) => ({ '@type': 'Question', name: en['hw.q' + n], acceptedAnswer: { '@type': 'Answer', text: en['hw.a' + n] } })) },
    ],
  }),
};
for (const [name, [tk, dk, path, body, extra]] of Object.entries(pages)) {
  let html = head(tk, dk, path).replace('__TITLE__', esc(en[tk])).replace('__DESC__', esc(en[dk])) + body.join('\n') + '\n' + foot;
  if (extra) {
    html = html.replace('<link rel="manifest"', ldTag(LD[extra.ld]()) + '<link rel="manifest"');
    html = html.replace('<script type="module" src="/assets/page.js"></script>', `<script type="module" src="/assets/${extra.script}"></script>`);
  }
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
const urls = ['/', '/why', '/privacy', '/about', '/migrate', '/dev', '/how-it-works', ...files
  .map((p) => p.slice(pub.length).replace(/\\/g, '/'))
  .filter((u) => u.startsWith('/assets/') || u === '/manifest.webmanifest')];
const sw = readFileSync(join(root, 'src/sw.js'), 'utf8').replace('__VERSION__', ver).replace('__URLS__', JSON.stringify(urls));
writeFileSync(join(pub, 'sw.js'), sw);
console.log('build ok · sw version', ver, '·', urls.length, 'precached urls');
