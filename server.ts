// Launch entry for the Studio copy. One decision, stated explicitly:
//  - DATABASE_URL + VIP_EXPECTED_DATABASE + VIP_TRUSTED_ORIGIN all set -> connected mode (fails closed on any error).
//  - none of the three set -> demo mode (the existing offline demo, served as static build or Vite in dev).
//  - only some set -> refuse to start. Never a silent fallback from connected to demo.
import express from 'express';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// <sql-env-adapter> (Studio SQL_* adapter; the test evaluates this exact block)
const SQL = ['SQL_HOST', 'SQL_USER', 'SQL_PASSWORD', 'SQL_DB_NAME'];
const has = (env: NodeJS.ProcessEnv, k: string) => typeof env[k] === 'string' && env[k] !== '';

function applySqlEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  if (has(env, 'DATABASE_URL')) return false;
  if (!has(env, 'VIP_EXPECTED_DATABASE') || !has(env, 'VIP_TRUSTED_ORIGIN')) return false;
  const present = SQL.filter(k => has(env, k));
  if (present.length === 0) return false;
  if (present.length !== SQL.length) throw new Error('Incomplete SQL_* configuration');
  if (env.SQL_DB_NAME !== env.VIP_EXPECTED_DATABASE) throw new Error('SQL_DB_NAME does not match VIP_EXPECTED_DATABASE');
  const e = encodeURIComponent;
  const auth = e(env.SQL_USER) + ':' + e(env.SQL_PASSWORD);
  const host = env.SQL_HOST;
  env.DATABASE_URL = host.startsWith('/')
    ? 'postgresql://' + auth + '@localhost/' + e(env.SQL_DB_NAME) + '?host=' + e(host)
    : 'postgresql://' + auth + '@' + (host.includes(':') && !host.startsWith('[') ? '[' + host + ']' : host) + '/' + e(env.SQL_DB_NAME);
  return true;
}
// </sql-env-adapter>
try { applySqlEnv(process.env); } catch { process.stderr.write('Invalid SQL_* configuration. Refusing to start.\n'); process.exit(1); }
const names = ['DATABASE_URL', 'VIP_EXPECTED_DATABASE', 'VIP_TRUSTED_ORIGIN'] as const;
const present = names.filter(n => typeof process.env[n] === 'string' && process.env[n] !== '');

// Demo-mode hardening headers. Production (static dist) gets a strict CSP: the built bundle
// needs no inline scripts. Dev (Vite) needs inline scripts and the HMR websocket, so it gets
// the relaxed DEV variant. Either way: no framing, no sniffing, no referrer, no stored cache.
const CSP_SHARED = "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const CSP_PROD = "default-src 'self'; script-src 'self'; connect-src 'self'; " + CSP_SHARED;
const CSP_DEV = "default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; " + CSP_SHARED;

async function demo() {
  const app = express();
  app.disable('x-powered-by');
  const production = process.env.NODE_ENV === 'production';
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', production ? CSP_PROD : CSP_DEV);
    next();
  });
  if (production) {
    const dist = path.resolve(process.cwd(), 'dist');
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => process.stdout.write('Demo mode (no database configured) on port ' + port + '\n'));
}

if (present.length === 0) {
  demo().catch(() => { process.stderr.write('Demo server failed.\n'); process.exit(1); });
} else if (present.length === names.length) {
  require('./backend/studio-server.cjs').main().catch(() => { process.stderr.write('Studio runtime failed closed.\n'); process.exit(1); });
} else {
  process.stderr.write('Incomplete connected-mode configuration. Refusing to start.\n');
  process.exit(1);
}
