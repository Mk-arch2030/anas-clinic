'use strict';
// Real client source behind Cloud Run. The socket peer is Google's proxy, not the caller.
// Each trusted proxy appends the address it saw to X-Forwarded-For, so the only entries we
// can trust are the last N (N = VIP_PROXY_HOPS, default 1: Cloud Run alone, the last entry
// is the caller Cloud Run saw). Behind a Google load balancer set VIP_PROXY_HOPS=2.
// Entries before those are client-supplied and can be forged, so they are never used.
// If the header is missing or shorter than N, fall back to the socket peer.
function proxyHops(env = process.env) {
  const n = Number.parseInt(env.VIP_PROXY_HOPS ?? '1', 10);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 1;
}

function clientSource(request, hops = proxyHops()) {
  const xff = request.headers['x-forwarded-for'];
  if (typeof xff === 'string') {
    const parts = xff.split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length >= hops) return parts[parts.length - hops];
  }
  return request.raw.socket.remoteAddress || 'unknown';
}

module.exports = { clientSource, proxyHops };
