'use strict';

const assert = require('assert');
const { resolveRunMode } = require('../functions/runMode');

describe('run mode', function () {
  it('defaults to an org hub', function () {
    const run = resolveRunMode({});
    assert.strictEqual(run.mode, 'org');
    assert.strictEqual(run.label, 'org');
    assert.strictEqual(run.org, null);
    assert.deepStrictEqual(run.features, {
      fabricNode: true,
      webrtc: true,
      federations: true,
      votes: true,
      hubProxy: false
    });
    assert.deepStrictEqual(run.fabric, { node: true, port: 7777, interface: '0.0.0.0' });
    assert.strictEqual(run.federationOrigin, 'https://goon.vc');
  });

  it('treats public and permafleet-public as PERMAFLEET Public', function () {
    for (const mode of ['public', 'permafleet-public', 'PUBLIC']) {
      const run = resolveRunMode({ GOON_MODE: mode });
      assert.strictEqual(run.mode, 'public', mode);
      assert.strictEqual(run.label, 'PERMAFLEET Public');
      assert.deepStrictEqual(run.features, {
        fabricNode: false,
        webrtc: false,
        federations: false,
        votes: false,
        hubProxy: true
      });
      assert.strictEqual(run.fabric.interface, null);
      assert.strictEqual(run.federationOrigin, null);
    }
  });

  it('lets each flag override the mode', function () {
    const org = resolveRunMode({
      GOON_MODE: 'org',
      GOON_FABRIC_NODE: '0',
      GOON_WEBRTC: 'false',
      GOON_FEDERATIONS: '0',
      GOON_VOTES: '0',
      GOON_HUB_PROXY: '1',
      GOON_ORG: 'trde',
      FABRIC_PORT: '7779',
      FABRIC_INTERFACE: '127.0.0.1',
      GOON_FEDERATION_ORIGIN: 'https://votes.example'
    });
    assert.strictEqual(org.org, 'TRDE');
    assert.deepStrictEqual(org.features, {
      fabricNode: false,
      webrtc: false,
      federations: false,
      votes: false,
      hubProxy: true
    });
    assert.strictEqual(org.fabric.port, 7779);
    assert.strictEqual(org.fabric.interface, null, 'no listen, so no bind address');
    assert.strictEqual(org.federationOrigin, null, 'votes are off');

    const pub = resolveRunMode({
      GOON_MODE: 'public',
      GOON_FABRIC_NODE: '1',
      GOON_WEBRTC: 'true',
      GOON_FEDERATIONS: '1',
      GOON_VOTES: '1',
      GOON_HUB_PROXY: '0',
      FABRIC_INTERFACE: '10.0.0.8'
    });
    assert.strictEqual(pub.features.fabricNode, true);
    assert.strictEqual(pub.features.webrtc, true);
    assert.strictEqual(pub.features.federations, true);
    assert.strictEqual(pub.features.votes, true);
    assert.strictEqual(pub.features.hubProxy, false);
    assert.strictEqual(pub.fabric.interface, '10.0.0.8');
    assert.strictEqual(pub.federationOrigin, 'https://goon.vc');
  });
});
