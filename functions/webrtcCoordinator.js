'use strict';

/**
 * @fileoverview WebRTC signaling for an org hub. Browsers on this origin
 * register a peer id on their WebSocket, and a signal (SDP, ICE) is delivered
 * only to the socket that registered the target, and only from the socket
 * that registered the sender. This is the coordinator role Hub plays in
 * `SendWebRTCSignal`. It does not relay WebRTC data-channel traffic onto the
 * Fabric mesh.
 */

const Message = require('@fabric/core/types/message');

/**
 * Remember which socket registered `peerId`. An id held by another open
 * socket is refused. A caller with no socket may register only while the id
 * is free.
 * @param {Map<string, Object>} connections
 * @param {string} peerId
 * @param {Object} [context] `{ connection }` from the JSON-RPC call
 * @returns {{ ok: boolean, message?: string }}
 */
function bindWebRtcPeer (connections, peerId, context) {
  const id = String(peerId || '');
  const connection = context && context.connection;
  const held = connections.get(id);
  if (!connection) {
    if (held && held.readyState === 1) return { ok: false, message: 'peerId is registered by another connection' };
    return { ok: true };
  }
  if (held && held !== connection && held.readyState === 1) {
    return { ok: false, message: 'peerId is registered by another connection' };
  }
  if (held !== connection) {
    connections.set(id, connection);
    if (typeof connection.once === 'function') {
      connection.once('close', () => {
        if (connections.get(id) === connection) connections.delete(id);
      });
    }
  }
  return { ok: true };
}

/**
 * Deliver one signal to the socket that registered `toPeerId`.
 * @param {Map<string, Object>} connections
 * @param {Object} context
 * @param {string} fromPeerId
 * @param {string} toPeerId
 * @param {function(Object): void} send
 * @returns {{ status: string, message?: string }}
 */
function relayWebRtcSignal (connections, context, fromPeerId, toPeerId, send) {
  if (!fromPeerId || !toPeerId) {
    return { status: 'error', message: 'fromPeerId, toPeerId, and signal are required' };
  }
  if (!context || !context.connection || connections.get(String(fromPeerId)) !== context.connection) {
    return { status: 'error', message: 'fromPeerId is not registered on this connection' };
  }
  const target = connections.get(String(toPeerId));
  if (!target || target.readyState !== 1) {
    return { status: 'error', message: 'toPeerId is not connected to this Hub' };
  }
  send(target);
  return { status: 'success' };
}

/**
 * Replace the server's WebRTC registry methods so registration is bound to
 * the calling socket, and register `SendWebRTCSignal`.
 * @param {Object} http `@fabric/http` HTTPServer
 * @returns {Map<string, Object>}
 */
function attachWebRtcCoordinator (http) {
  const connections = new Map();
  const register = http._rpcRegisterWebRtcPeer.bind(http);
  const unregister = http._rpcUnregisterWebRtcPeer.bind(http);

  http._registerMethod('RegisterWebRTCPeer', function (context, peer) {
    const result = register(peer);
    if (!result || !result.ok) return result;
    const bound = bindWebRtcPeer(connections, result.id, context);
    if (!bound.ok) {
      try { unregister({ id: result.id, secret: result.secret }); } catch (_) { /* registry row is dropped with the refusal */ }
      return { ok: false, message: bound.message };
    }
    return result;
  }, { withContext: true });

  http._registerMethod('UnregisterWebRTCPeer', function (peer) {
    const result = unregister(peer);
    if (result && result.ok) connections.delete(String(result.id));
    return result;
  });

  http._registerMethod('SendWebRTCSignal', function (context, options) {
    const fields = options || {};
    const fromPeerId = fields.fromPeerId;
    const toPeerId = fields.toPeerId;
    const signal = fields.signal;
    if (!fromPeerId || !toPeerId || !signal) {
      return { status: 'error', message: 'fromPeerId, toPeerId, and signal are required' };
    }
    let msg;
    try {
      msg = Message.fromVector(['JSONCall', JSON.stringify({
        method: 'JSONCallResult',
        params: [null, { type: 'WebRTCSignal', fromPeerId: String(fromPeerId), toPeerId: String(toPeerId), signal }]
      })]);
    } catch (error) {
      return { status: 'error', message: error && error.message ? error.message : String(error) };
    }
    return relayWebRtcSignal(connections, context, String(fromPeerId), String(toPeerId), (target) => {
      target.send(msg.toBuffer());
    });
  }, { withContext: true });

  return connections;
}

module.exports = {
  attachWebRtcCoordinator,
  bindWebRtcPeer,
  relayWebRtcSignal
};
