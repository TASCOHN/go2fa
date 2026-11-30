// Language: ?lang= → browser languages (vi → Vietnamese, otherwise English). Nothing is stored.
export const S = {
  en: {
    'doc.title': '2FA code generator — get your TOTP code locally | go2fa',
    'doc.desc': 'Free 2FA code generator that runs in your browser. Paste your own Base32 secret or otpauth:// link and get the TOTP code. Nothing is sent, nothing is stored.',
    'nav.why': 'Why trust it', 'nav.privacy': 'Privacy', 'nav.about': 'About',
    'skip': 'Skip to content',
    'theme.dark': 'Dark', 'theme.light': 'Light', 'theme.to_dark': 'Switch to dark theme', 'theme.to_light': 'Switch to light theme',
    'h1': '2FA code generator',
    'sub': 'Paste your own secret and get the 6-digit code. It is computed inside this tab. Nothing is sent. Nothing is stored. Close the tab and it is gone.',
    'cell.a': 'Account A', 'cell.b': 'Account B',
    'in.label': 'Secret (Base32) or otpauth:// link',
    'in.ph': 'JBSW Y3DP EHPK 3PXP  or  otpauth://totp/…',
    'in.note': 'One secret of your own at a time. Spaces and dashes are fine.',
    'code.now': 'Current code', 'code.next': 'Next code',
    'secs': 's left', 'copy': 'Copy', 'copied': 'Copied', 'copyfail': 'Copy failed. Select the code and copy by hand.',
    'hide': 'Hide codes', 'show': 'Show codes', 'hidden.sr': 'Code hidden',
    'old.on': 'Show last 3 codes', 'old.off': 'Hide last 3 codes',
    'old.label': 'Already expired · the server may still accept it',
    'add': '+ Second account', 'remove': 'Remove account B',
    'clear': 'Clear everything',
    'opt.autocopy': 'Copy the code automatically when it appears',
    'opt.wipe': 'Try to clear the clipboard 30 s after copying (browsers may refuse)',
    'chk.h': 'Check a code',
    'chk.p': 'A code was rejected? Paste it here. We tell you which 30-second window it belongs to, and how far your device clock is off.',
    'chk.in': 'Code (6–8 digits)', 'chk.btn': 'Check', 'chk.which': 'Check against',
    'chk.need': 'Enter a secret above first.',
    'chk.bad': 'A code is 6 to 8 digits.',
    'chk.0': 'This is the current code. If the site still rejects it, the problem is not your clock.',
    'chk.m': 'Matches {n} step(s) ago ({s} s). Your authenticator was about {s} s behind, or the code expired while you typed. Turn on automatic time sync on that device.',
    'chk.p1': 'Matches {n} step(s) ahead ({s} s). The device that made this code runs about {s} s fast. Turn on automatic time sync on it.',
    'chk.none': 'No match within ±3 windows. Wrong secret, wrong digits or algorithm, or the clock is more than 90 s off.',
    'clock.checking': 'Checking device clock…',
    'clock.ok': 'Device clock OK (off by about {s} s).',
    'clock.warn': 'Your device clock is about {s} s off. Codes may be rejected.',
    'clock.bad': 'Your device clock is about {s} s off. Codes will probably be rejected. Fix the time sync, or use server time below.',
    'clock.none': 'Clock not checked (offline).',
    'clock.use': 'Use server time', 'clock.using': 'Using server time',
    'err.BAD_CHAR': 'Base32 has no “{c}”. Only letters A–Z and digits 2–7 are used. Check for 0 vs O and 1 vs I vs L.',
    'err.TOO_SHORT': 'This is too short for a secret ({n} characters). Real secrets have 16 or more.',
    'err.PIPE': 'This looks like a list or an “id|password|2fa” line. This tool handles only your own single secret, one at a time.',
    'err.MULTILINE': 'This looks like a list. This tool handles only your own single secret, one at a time.',
    'err.MIGRATION': 'otpauth-migration:// links (Google Authenticator export) will be supported in a later version.',
    'err.BAD_URI': 'This otpauth:// link is not valid.',
    'err.UNSUPPORTED': 'Only time-based (totp) links are supported in this version.',
    'err.BAD_ALGO': 'Unsupported algorithm in this link.',
    'err.PARSE': 'Could not read this secret.',
    'offline': 'Offline-ready · no secret is sent', 'update': 'A new version is ready.', 'reload': 'Reload',
    'kbd': 'Shortcuts (when focus is not in a text box): C copy · N copy next · H hide · D old codes · 2 account B · Esc clear all.',
    'foot.house': 'Same house as', 'foot.own': 'For your own accounts only.',
    'lang.other': 'Tiếng Việt',
    'why.title': 'Why you can trust this page | go2fa', 'why.desc': 'How go2fa works, and how to check for yourself that your 2FA secret never leaves your browser.',
    'why.h1': 'Why you can trust this page',
    'why.p1': 'You are pasting something sensitive, so do not take our word for it. Check it.',
    'why.h2a': 'What it does', 'why.a': 'The page reads your secret, decodes it, and computes the one-time code with your browser’s built-in crypto (WebCrypto, HMAC). The code is the same one your authenticator app would show. There is no server step.',
    'why.h2b': 'Check it yourself (1 minute)',
    'why.b1': 'Open this page, then open DevTools (F12) and go to the Network tab.',
    'why.b2': 'Paste a demo secret such as JBSWY3DPEHPK3PXP into the box.',
    'why.b3': 'Look at the list. The only request after the page loads is /time (it returns the server clock so we can warn you if your clock is off). It carries no secret. Nothing else appears.',
    'why.b4': 'Turn off your network and reload. The page still works, because it runs from your device.',
    'why.h2c': 'What the browser is told to enforce',
    'why.c': 'The page ships a strict Content-Security-Policy: scripts, styles, images and connections only from this site itself; no frames; no plugins. A script from anywhere else cannot run, and the page cannot send data to any other host.',
    'why.h2d': 'Source code', 'why.d': 'MIT licensed. The core is one file of plain JavaScript using WebCrypto, no libraries. The public repository link will be added here when it is published.',
    'why.h2e': 'What it will not do', 'why.e': 'It does not accept lists of accounts, does not check whether accounts are alive, and has no links or URLs that contain a secret. See About.',
    'priv.title': 'Privacy | go2fa', 'priv.desc': 'go2fa privacy: no cookies, no tracking, no analytics, no storage of secrets or codes.',
    'priv.h1': 'Privacy',
    'priv.p1': 'Secrets and codes: computed in your browser memory only. Never sent to us or anyone. Never written to localStorage, IndexedDB or cookies. Close the tab and they are gone.',
    'priv.p2': 'No cookies. No analytics scripts. No third-party scripts, fonts or images. No ads.',
    'priv.p3': 'Language: chosen from the ?lang= address or your browser’s language list. Not stored.',
    'priv.p4': 'Server side: the site is hosted on Cloudflare Pages. Like any web host, Cloudflare sees the standard request data (IP address, page address, browser type) at its edge. We read only aggregate traffic numbers from Cloudflare. Your secret is not part of any request.',
    'priv.p5': 'Offline copy: once loaded, a service worker keeps the page files in your browser so it works offline. It never stores a secret.',
    'about.title': 'About | go2fa', 'about.desc': 'go2fa is a small, open-source tool for getting your own 2FA codes. Same house as Key Atlas.',
    'about.h1': 'About go2fa',
    'about.p1': 'go2fa gets the 2FA code for your own accounts when you have the secret but not the phone: a new device, a lost app, a developer testing a login flow.',
    'about.p2': 'It is built by the same people as',
    'about.p3': 'The goal is traffic and trust, not money: no ads, no affiliate links, no tracking. MIT licensed.',
    'about.h2': 'What it will not do',
    'about.n1': 'Accept lists of accounts or “id|password|2fa” lines.',
    'about.n2': 'Check whether an account is alive or dead.',
    'about.n3': 'Provide SMS codes, temporary mail, or ways to dodge platform detection.',
    'about.n4': 'Put a secret in a link or send it to any server, including ours.',
    'about.dev': 'For developers and AI assistants: the same code generator is on npm as go2fa (CLI: npx go2fa selftest) and as a local MCP server, app.go2fa/go2fa in the official MCP registry. Secrets stay on your machine and are never returned.',
    'about.contact': 'Contact:',
    'about.p4': 'Use it only for accounts that are yours. It is not meant for, and not promoted in, account-trading groups.',
    'nf.title': 'Page not found | go2fa', 'nf.h1': 'Page not found', 'nf.p': 'There is nothing at this address.', 'nf.home': 'Back to the code generator',
  },
  vi: {
    'doc.title': 'Lấy mã 2FA — tạo mã TOTP ngay trên trình duyệt | go2fa',
    'doc.desc': 'Công cụ lấy mã 2FA miễn phí, chạy ngay trong trình duyệt. Dán secret Base32 hoặc link otpauth:// của chính bạn để ra mã TOTP. Không gửi đi đâu, không lưu gì.',
    'nav.why': 'Vì sao tin được', 'nav.privacy': 'Quyền riêng tư', 'nav.about': 'Giới thiệu',
    'skip': 'Chuyển tới nội dung',
    'theme.dark': 'Tối', 'theme.light': 'Sáng', 'theme.to_dark': 'Chuyển sang nền tối', 'theme.to_light': 'Chuyển sang nền sáng',
    'h1': 'Lấy mã 2FA',
    'sub': 'Dán secret của chính bạn để ra mã 6 số. Mã được tính ngay trong tab này. Không gửi đi, không lưu. Đóng tab là mất.',
    'cell.a': 'Tài khoản A', 'cell.b': 'Tài khoản B',
    'in.label': 'Secret (Base32) hoặc link otpauth://',
    'in.ph': 'JBSW Y3DP EHPK 3PXP  hoặc  otpauth://totp/…',
    'in.note': 'Mỗi lần một secret của chính bạn. Có khoảng trắng hay gạch ngang đều được.',
    'code.now': 'Mã hiện tại', 'code.next': 'Mã kế tiếp',
    'secs': 'giây còn lại', 'copy': 'Sao chép', 'copied': 'Đã chép', 'copyfail': 'Không chép được. Hãy bôi đen mã và chép tay.',
    'hide': 'Ẩn mã', 'show': 'Hiện mã', 'hidden.sr': 'Mã đang ẩn',
    'old.on': 'Hiện 3 mã vừa qua', 'old.off': 'Ẩn 3 mã vừa qua',
    'old.label': 'Đã qua · máy chủ có thể vẫn nhận',
    'add': '+ Tài khoản thứ hai', 'remove': 'Bỏ tài khoản B',
    'clear': 'Xóa hết',
    'opt.autocopy': 'Tự sao chép mã khi mã hiện ra',
    'opt.wipe': 'Thử xóa clipboard sau 30 giây khi đã chép (trình duyệt có thể từ chối)',
    'chk.h': 'Kiểm mã',
    'chk.p': 'Mã bị từ chối? Dán vào đây. Chúng tôi cho biết mã thuộc kỳ 30 giây nào và đồng hồ máy bạn lệch bao nhiêu.',
    'chk.in': 'Mã (6–8 số)', 'chk.btn': 'Kiểm', 'chk.which': 'Kiểm theo',
    'chk.need': 'Hãy nhập secret ở trên trước.',
    'chk.bad': 'Mã có từ 6 đến 8 chữ số.',
    'chk.0': 'Đây là mã hiện tại. Nếu trang vẫn từ chối thì lỗi không nằm ở đồng hồ của bạn.',
    'chk.m': 'Khớp với {n} kỳ trước ({s} giây). Ứng dụng tạo mã của bạn chậm khoảng {s} giây, hoặc mã đã hết hạn lúc bạn gõ. Hãy bật đồng bộ giờ tự động trên thiết bị đó.',
    'chk.p1': 'Khớp với {n} kỳ sau ({s} giây). Thiết bị tạo mã này chạy nhanh khoảng {s} giây. Hãy bật đồng bộ giờ tự động trên thiết bị đó.',
    'chk.none': 'Không khớp trong ±3 kỳ. Có thể sai secret, sai số chữ số hoặc thuật toán, hoặc đồng hồ lệch hơn 90 giây.',
    'clock.checking': 'Đang kiểm đồng hồ máy…',
    'clock.ok': 'Đồng hồ máy ổn (lệch khoảng {s} giây).',
    'clock.warn': 'Đồng hồ máy bạn lệch khoảng {s} giây. Mã có thể bị từ chối.',
    'clock.bad': 'Đồng hồ máy bạn lệch khoảng {s} giây. Mã nhiều khả năng bị từ chối. Hãy bật đồng bộ giờ, hoặc dùng giờ máy chủ bên dưới.',
    'clock.none': 'Không kiểm được đồng hồ (đang offline).',
    'clock.use': 'Dùng giờ máy chủ', 'clock.using': 'Đang dùng giờ máy chủ',
    'err.BAD_CHAR': 'Base32 không có “{c}”. Chỉ dùng chữ A–Z và số 2–7. Hãy soát nhầm 0 với O, 1 với I hoặc L.',
    'err.TOO_SHORT': 'Quá ngắn so với một secret ({n} ký tự). Secret thật có từ 16 ký tự.',
    'err.PIPE': 'Chuỗi này giống một danh sách hoặc dòng “id|mật khẩu|2fa”. Công cụ chỉ xử lý từng secret của chính bạn, mỗi lần một cái.',
    'err.MULTILINE': 'Chuỗi này giống một danh sách. Công cụ chỉ xử lý từng secret của chính bạn, mỗi lần một cái.',
    'err.MIGRATION': 'Link otpauth-migration:// (xuất từ Google Authenticator) sẽ được hỗ trợ ở bản sau.',
    'err.BAD_URI': 'Link otpauth:// này không hợp lệ.',
    'err.UNSUPPORTED': 'Bản này chỉ hỗ trợ link theo thời gian (totp).',
    'err.BAD_ALGO': 'Link này dùng thuật toán chưa được hỗ trợ.',
    'err.PARSE': 'Không đọc được secret này.',
    'offline': 'Dùng được khi offline · không gửi secret', 'update': 'Đã có bản mới.', 'reload': 'Tải lại',
    'kbd': 'Phím tắt (khi con trỏ không nằm trong ô nhập): C chép · N chép mã kế · H ẩn/hiện · D mã cũ · 2 tài khoản B · Esc xóa hết.',
    'foot.house': 'Cùng nhà với', 'foot.own': 'Chỉ dùng cho tài khoản của chính bạn.',
    'lang.other': 'English',
    'why.title': 'Vì sao tin được trang này | go2fa', 'why.desc': 'go2fa hoạt động thế nào và cách tự kiểm chứng secret 2FA không rời khỏi trình duyệt của bạn.',
    'why.h1': 'Vì sao tin được trang này',
    'why.p1': 'Bạn đang dán thứ rất nhạy cảm, nên đừng tin lời chúng tôi. Hãy tự kiểm.',
    'why.h2a': 'Trang làm gì', 'why.a': 'Trang đọc secret, giải mã, rồi tính mã dùng một lần bằng bộ mật mã có sẵn của trình duyệt (WebCrypto, HMAC). Mã giống hệt mã ứng dụng authenticator của bạn hiện ra. Không có bước nào chạy trên máy chủ.',
    'why.h2b': 'Tự kiểm trong 1 phút',
    'why.b1': 'Mở trang này, bật DevTools (F12), chọn tab Network.',
    'why.b2': 'Dán secret thử như JBSWY3DPEHPK3PXP vào ô nhập.',
    'why.b3': 'Nhìn danh sách. Request duy nhất sau khi tải trang là /time (trả giờ máy chủ để cảnh báo khi đồng hồ máy bạn lệch). Request này không mang secret. Không có gì khác.',
    'why.b4': 'Tắt mạng rồi tải lại. Trang vẫn chạy vì nó chạy ngay trên thiết bị của bạn.',
    'why.h2c': 'Trình duyệt được yêu cầu chặn những gì',
    'why.c': 'Trang gửi kèm Content-Security-Policy chặt: script, style, ảnh và kết nối chỉ từ chính site này; không khung nhúng; không plugin. Script từ nơi khác không chạy được và trang không thể gửi dữ liệu tới máy chủ nào khác.',
    'why.h2d': 'Mã nguồn', 'why.d': 'Giấy phép MIT. Phần lõi là một file JavaScript thuần dùng WebCrypto, không thư viện. Link kho mã công khai sẽ được thêm vào đây khi đăng.',
    'why.h2e': 'Những gì sẽ không làm', 'why.e': 'Không nhận danh sách tài khoản, không kiểm tài khoản sống hay chết, không có link hoặc đường dẫn chứa secret. Xem trang Giới thiệu.',
    'priv.title': 'Quyền riêng tư | go2fa', 'priv.desc': 'Quyền riêng tư của go2fa: không cookie, không theo dõi, không analytics, không lưu secret hay mã.',
    'priv.h1': 'Quyền riêng tư',
    'priv.p1': 'Secret và mã: chỉ tính trong bộ nhớ trình duyệt của bạn. Không gửi cho chúng tôi hay ai khác. Không ghi vào localStorage, IndexedDB hay cookie. Đóng tab là mất.',
    'priv.p2': 'Không cookie. Không script analytics. Không script, font hay ảnh của bên thứ ba. Không quảng cáo.',
    'priv.p3': 'Ngôn ngữ: lấy từ địa chỉ ?lang= hoặc danh sách ngôn ngữ của trình duyệt. Không lưu.',
    'priv.p4': 'Phía máy chủ: site chạy trên Cloudflare Pages. Như mọi dịch vụ web, Cloudflare thấy dữ liệu request thông thường (địa chỉ IP, địa chỉ trang, loại trình duyệt) ở tầng edge. Chúng tôi chỉ đọc số liệu truy cập tổng hợp từ Cloudflare. Secret của bạn không nằm trong request nào.',
    'priv.p5': 'Bản dùng offline: sau khi tải, service worker giữ các file của trang trong trình duyệt để chạy khi mất mạng. Nó không bao giờ lưu secret.',
    'about.title': 'Giới thiệu | go2fa', 'about.desc': 'go2fa là công cụ nhỏ, mã nguồn mở, để lấy mã 2FA của chính bạn. Cùng nhà với Key Atlas.',
    'about.h1': 'Giới thiệu go2fa',
    'about.p1': 'go2fa giúp lấy mã 2FA cho tài khoản của chính bạn khi có secret nhưng không có điện thoại: máy mới, mất ứng dụng, hoặc lập trình viên thử luồng đăng nhập.',
    'about.p2': 'Công cụ do cùng nhóm làm với',
    'about.p3': 'Mục tiêu là lưu lượng truy cập và uy tín, không phải tiền: không quảng cáo, không link affiliate, không theo dõi. Giấy phép MIT.',
    'about.h2': 'Những gì sẽ không làm',
    'about.n1': 'Nhận danh sách tài khoản hay dòng “id|mật khẩu|2fa”.',
    'about.n2': 'Kiểm tài khoản sống hay chết.',
    'about.n3': 'Cung cấp mã SMS, mail tạm, hay cách né phát hiện của nền tảng.',
    'about.n4': 'Đưa secret vào link hoặc gửi tới bất kỳ máy chủ nào, kể cả của chúng tôi.',
    'about.dev': 'Cho lập trình viên và trợ lý AI: cùng bộ tạo mã có trên npm với tên go2fa (CLI: npx go2fa selftest) và dưới dạng MCP server chạy cục bộ, app.go2fa/go2fa trong registry MCP chính thức. Secret nằm lại trên máy bạn và không bao giờ được trả về.',
    'about.contact': 'Liên hệ:',
    'about.p4': 'Chỉ dùng cho tài khoản của chính bạn. Công cụ không dành cho, và không quảng bá trong, các nhóm mua bán tài khoản.',
    'nf.title': 'Không tìm thấy trang | go2fa', 'nf.h1': 'Không tìm thấy trang', 'nf.p': 'Không có gì ở địa chỉ này.', 'nf.home': 'Về trang lấy mã',
  },
};

export function detectLang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'vi' || q === 'en') return q;
  } catch {}
  const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']);
  return list.some((l) => /^vi\b/i.test(l)) ? 'vi' : 'en';
}

let cur = 'en';
export const lang = () => cur;
export function t(key, vars) {
  let s = (S[cur] && S[cur][key]) ?? S.en[key] ?? key;
  if (vars) for (const k in vars) s = s.replaceAll('{' + k + '}', vars[k]);
  return s;
}

export function applyLang(l, { fromUser = false } = {}) {
  cur = l;
  document.documentElement.lang = l;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
  for (const el of document.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel));
  const dk = document.body.dataset.title; // key for <title>
  if (dk) document.title = t(dk);
  const dd = document.body.dataset.desc;
  const m = document.querySelector('meta[name="description"]');
  if (dd && m) m.content = t(dd);
  if (fromUser) {
    const u = new URL(location.href); u.searchParams.set('lang', l);
    history.replaceState(null, '', u);
  }
  const explicit = new URLSearchParams(location.search).get('lang');
  for (const a of document.querySelectorAll('a[data-int]')) {
    const base = a.dataset.int;
    a.href = explicit ? base + (base.includes('?') ? '&' : '?') + 'lang=' + explicit : base;
  }
  const sw = document.getElementById('lang-switch');
  if (sw) sw.textContent = t('lang.other');
  document.dispatchEvent(new CustomEvent('langchange'));
}

export function initLang() {
  applyLang(detectLang());
  const sw = document.getElementById('lang-switch');
  if (sw) sw.addEventListener('click', () => applyLang(cur === 'vi' ? 'en' : 'vi', { fromUser: true }));
}
