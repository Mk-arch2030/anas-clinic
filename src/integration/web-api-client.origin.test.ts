import test from 'node:test';
import assert from 'node:assert/strict';
import { connectedMode, isProtectedOrigin, TEST_ORIGIN } from './web-api-client';
function meta(content: string | undefined) {
  (globalThis as any).document = { querySelector: () => content === undefined ? null : { getAttribute: () => content } };
}
test('origin mode: loopback test origin stays protected', () => { meta(undefined); assert.equal(connectedMode(TEST_ORIGIN), 'protected'); });
test('origin mode: no meta on another origin stays demo (existing behaviour)', () => { meta(undefined); assert.equal(connectedMode('https://x.run.app'), 'demo'); assert.equal(isProtectedOrigin('https://x.run.app'), false); });
test('origin mode: matching https meta is protected', () => { meta('https://x.run.app'); assert.equal(connectedMode('https://x.run.app'), 'protected'); assert.equal(isProtectedOrigin('https://x.run.app'), true); });
test('origin mode: meta present but different origin fails explicitly, not demo', () => { meta('https://x.run.app'); assert.equal(connectedMode('https://evil.example'), 'misconfigured'); assert.equal(isProtectedOrigin('https://evil.example'), false); });
test('origin mode: non-https or path meta is misconfigured', () => { meta('http://x.example'); assert.equal(connectedMode('http://x.example'), 'misconfigured'); meta('https://x.run.app/p'); assert.equal(connectedMode('https://x.run.app/p'), 'misconfigured'); });
