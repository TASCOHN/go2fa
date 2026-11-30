// RFC 6238 Appendix B vectors (8 digits). Used by `go2fa selftest`. SHA256/SHA512 use the extended seeds of the RFC reference code.
import { code } from './core.js';

const enc = (s) => new TextEncoder().encode(s);
const SEED = {
  SHA1: enc('12345678901234567890'),
  SHA256: enc('12345678901234567890123456789012'),
  SHA512: enc('1234567890123456789012345678901234567890123456789012345678901234'),
};
const TIMES = [59, 1111111109, 1111111111, 1234567890, 2000000000, 20000000000];
const EXPECT = {
  SHA1: ['94287082', '07081804', '14050471', '89005924', '69279037', '65353130'],
  SHA256: ['46119246', '68084774', '67062674', '91819424', '90698825', '77737706'],
  SHA512: ['90693936', '25091201', '99943326', '93441116', '38618901', '47863826'],
};

export async function selftest() {
  const lines = [];
  let ok = 0, total = 0;
  for (const algo of Object.keys(SEED)) {
    let n = 0;
    for (let i = 0; i < TIMES.length; i++) {
      const got = await code(SEED[algo], { t: TIMES[i] * 1000, digits: 8, algo });
      total++; if (got === EXPECT[algo][i]) { ok++; n++; }
    }
    lines.push(`RFC 6238 ${algo}: ${n}/${TIMES.length}`);
  }
  return { ok, total, lines };
}
