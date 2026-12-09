'use strict';

const assert = require('assert');
const {
  attachWebRtcCoordinator,
  bindWebRtcPeer,
  relayWebRtcSignal
} = require('../functions/webrtcCoordinator');

function socket () {
  const handlers = {};
  return {
    readyState: 1,
    sent: [],
    send (buf) { this.sent.push(buf); },
    once (event, handler) { handlers[event] = handler; },
    close () { if (handlers.close) handlers.close(); }
  };
}

describe('WebRTC coordinator', function () {
  it('delivers a signal only to the socket that registered the target', function () {
    const connections = new Map();
    const from = socket();
    const to = socket();
    assert.deepStrictEqual(bindWebRtcPeer(connections, 'from', { connection: from }), { ok: true });
    assert.deepStrictEqual(bindWebRtcPeer(connections, 'to', { connection: to }), { ok: true });

    const stranger = socket();
    const refused = relayWebRtcSignal(connections, { connection: stranger }, 'from', 'to', (target) => target.send('nope'));
    assert.strictEqual(refused.status, 'error');
    assert.match(refused.message, /not registered/);
    assert.strictEqual(to.sent.length, 0);

    const sent = [];
    const ok = relayWebRtcSignal(connections, { connection: from }, 'from', 'to', (target) => {
      sent.push(target);
      target.send('signal');
    });
    assert.strictEqual(ok.status, 'success');
    assert.deepStrictEqual(sent, [to]);
    assert.deepStrictEqual(to.sent, ['signal']);
    assert.strictEqual(from.sent.length, 0);
  });

  it('refuses a second socket that tries to take a live peer id', function () {
    const connections = new Map();
    const first = socket();
    const second = socket();
    bindWebRtcPeer(connections, 'peer', { connection: first });
    const taken = bindWebRtcPeer(connections, 'peer', { connection: second });
    assert.strictEqual(taken.ok, false);
    assert.strictEqual(connections.get('peer'), first);
  });

  it('registers SendWebRTCSignal on the server and routes it', function () {
    const methods = {};
    const http = {
      _registerMethod (name, method, options) {
        methods[name] = method;
        this._methodOptions = this._methodOptions || {};
        this._methodOptions[name] = options || {};
      },
      _rpcRegisterWebRtcPeer (peer) {
        return { ok: true, id: peer.id, secret: 'secret' };
      },
      _rpcUnregisterWebRtcPeer (peer) {
        return { ok: true, id: peer.id };
      }
    };
    attachWebRtcCoordinator(http);
    const from = socket();
    const to = socket();
    const registered = methods.RegisterWebRTCPeer({ connection: from }, { id: 'from' });
    assert.strictEqual(registered.ok, true);
    methods.RegisterWebRTCPeer({ connection: to }, { id: 'to' });

    const refused = methods.SendWebRTCSignal(
      { connection: socket() },
      { fromPeerId: 'from', toPeerId: 'to', signal: { type: 'offer' } }
    );
    assert.strictEqual(refused.status, 'error');
    assert.strictEqual(to.sent.length, 0);

    const ok = methods.SendWebRTCSignal(
      { connection: from },
      { fromPeerId: 'from', toPeerId: 'to', signal: { type: 'offer' } }
    );
    assert.strictEqual(ok.status, 'success');
    assert.strictEqual(to.sent.length, 1);
    assert.strictEqual(from.sent.length, 0);
  });
});
