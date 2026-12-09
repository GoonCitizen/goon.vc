'use strict';

/**
 * @fileoverview How this install runs. Unset `GOON_MODE` is an org hub: a
 * listening Fabric node, WebRTC signaling for this site, and this org's seat
 * in the PERMAFLEET alliance. `GOON_MODE=public` (or `permafleet-public`) is
 * PERMAFLEET Public, the current goon.vc zipper. Each `GOON_*` flag overrides
 * its mode default (`1`/`true` on, `0`/`false` off).
 */

const FLAGS = Object.freeze([
  ['fabricNode', 'GOON_FABRIC_NODE', false],
  ['webrtc', 'GOON_WEBRTC', false],
  ['federations', 'GOON_FEDERATIONS', false],
  ['votes', 'GOON_VOTES', false],
  ['hubProxy', 'GOON_HUB_PROXY', true]
]);

/**
 * @param {string} name
 * @param {boolean} fallback
 * @param {Object} env
 * @returns {boolean}
 */
function flag (name, fallback, env) {
  const raw = env[name];
  if (raw === undefined || String(raw).trim() === '') return fallback;
  const value = String(raw).trim().toLowerCase();
  if (value === '1' || value === 'true') return true;
  if (value === '0' || value === 'false') return false;
  return fallback;
}

/**
 * @param {Object} [env]
 * @returns {{ mode: string, label: string, org: string|null, features: Object, fabric: { node: boolean, port: number, interface: string|null }, federationOrigin: string|null }}
 */
function resolveRunMode (env = process.env) {
  const raw = String(env.GOON_MODE || '').trim().toLowerCase();
  const mode = (raw === 'public' || raw === 'permafleet-public') ? 'public' : 'org';
  const isPublic = mode === 'public';
  const features = {};
  for (const [key, name, publicDefault] of FLAGS) {
    features[key] = flag(name, isPublic ? publicDefault : !publicDefault, env);
  }
  const port = Number(env.FABRIC_PORT);
  const org = String(env.GOON_ORG || '').trim().toUpperCase() || null;
  const origin = String(env.GOON_FEDERATION_ORIGIN || '').trim() || 'https://goon.vc';
  return {
    mode,
    label: isPublic ? 'PERMAFLEET Public' : 'org',
    org,
    features,
    fabric: {
      node: features.fabricNode,
      port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 7777,
      interface: features.fabricNode ? (String(env.FABRIC_INTERFACE || '').trim() || '0.0.0.0') : null
    },
    federationOrigin: features.votes ? origin : null
  };
}

module.exports = { resolveRunMode, flag };
