// GET /time → server clock in ms. _headers does not apply to Functions responses, so headers are set here.
export function onRequestGet() {
  return new Response(String(Date.now()), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    },
  });
}
