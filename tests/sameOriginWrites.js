'use strict';

const assert = require('assert');
const { createSameOriginWrites, sameOriginWriteAllowed } = require('../functions/sameOriginWrites');

function req (method, headers) {
  return { method, headers: Object.assign({ host: 'goon.vc', 'x-forwarded-proto': 'https' }, headers) };
}

describe('sameOriginWrites', function () {
  it('lets reads through from anywhere', function () {
    assert.ok(sameOriginWriteAllowed(req('GET', { cookie: 's=1', origin: 'https://relay.goon.vc', 'sec-fetch-site': 'same-site' })));
    assert.ok(sameOriginWriteAllowed(req('OPTIONS', { origin: 'https://evil.example' })));
  });

  it('lets writes through from this origin', function () {
    assert.ok(sameOriginWriteAllowed(req('POST', { cookie: 's=1', 'sec-fetch-site': 'same-origin', origin: 'https://goon.vc' })));
    assert.ok(sameOriginWriteAllowed(req('POST', { cookie: 's=1', origin: 'https://goon.vc' })), 'Origin alone, for browsers without Fetch Metadata');
    assert.ok(sameOriginWriteAllowed({ method: 'POST', headers: { host: '127.0.0.1:8080', cookie: 's=1', origin: 'http://127.0.0.1:8080' } }));
  });

  it('refuses a cookie-bearing write from a sibling host or another site', function () {
    assert.ok(!sameOriginWriteAllowed(req('POST', { cookie: 's=1', 'sec-fetch-site': 'same-site', origin: 'https://relay.goon.vc' })));
    assert.ok(!sameOriginWriteAllowed(req('POST', { cookie: 's=1', origin: 'https://hub.goon.vc' })));
    assert.ok(!sameOriginWriteAllowed(req('DELETE', { cookie: 's=1', 'sec-fetch-site': 'cross-site' })));
    assert.ok(!sameOriginWriteAllowed(req('POST', { cookie: 's=1', origin: 'null' })), 'an opaque origin is not this one');
    assert.ok(!sameOriginWriteAllowed(req('POST', { cookie: 's=1', origin: 'http://goon.vc' })), 'the scheme counts');
  });

  it('lets writes without a cookie, and non-browser clients, through', function () {
    assert.ok(sameOriginWriteAllowed(req('POST', { origin: 'https://other-org.example' })), 'no cookie, no member to act as');
    assert.ok(sameOriginWriteAllowed(req('POST', { cookie: 's=1' })), 'no Origin and no Sec-Fetch-Site: not a browser');
  });

  it('answers 403 and honors exemptions', function () {
    const mw = createSameOriginWrites({ exempt: (r) => r.url === '/services/rpc' });
    const res = { headers: {}, setHeader (k, v) { this.headers[k] = v; }, end (b) { this.body = b; } };
    let passed = 0;
    mw(Object.assign(req('POST', { cookie: 's=1', origin: 'https://relay.goon.vc' }), { url: '/services/bounties' }), res, () => passed++);
    assert.strictEqual(res.statusCode, 403);
    assert.strictEqual(JSON.parse(res.body).error, 'Cross-origin request refused');
    mw(Object.assign(req('POST', { cookie: 's=1', origin: 'https://relay.goon.vc' }), { url: '/services/rpc' }), res, () => passed++);
    assert.strictEqual(passed, 1);
  });
});
