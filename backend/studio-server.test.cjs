'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
test('server entry fails closed without config and leaks nothing', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'studio-server.cjs')], { env: { PATH: process.env.PATH, DATABASE_URL: 'postgres://u:topsecret@127.0.0.1:1/x' }, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(r.stderr.trim(), 'Studio runtime failed closed.');
  assert.ok(!(r.stdout + r.stderr).includes('topsecret'));
});
test('server entry fails closed when the database is unreachable', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'studio-server.cjs')], { env: { PATH: process.env.PATH, DATABASE_URL: 'postgres://u:topsecret@127.0.0.1:1/vip_x', VIP_EXPECTED_DATABASE: 'vip_x', VIP_TRUSTED_ORIGIN: 'https://x.run.app', VIP_ASSETS_DIR: path.resolve(__dirname, '../dist') }, encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 1);
  assert.ok(!(r.stdout + r.stderr).includes('topsecret'));
});
