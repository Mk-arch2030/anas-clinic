'use strict';
// Real client source behind Cloud Run. Google fronts the service, so the socket peer is
// Google's proxy, not the caller. Cloud Run appends the real client IP to X-Forwarded-For:
// with a client-supplied header present the real client is the second-to-last entry; with a
// single entry it is that entry. Anything else falls back to the socket peer.
function clientSource(request) {
  const xff = request.headers['x-forwarded-for'];
  if (typeof xff === 'string') {
    const parts = xff.split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length >= 2) return parts[parts.length - 2];
    if (parts.length === 1) return parts[0];
  }
  return request.raw.socket.remoteAddress || 'unknown';
}

module.exports = { clientSource };
