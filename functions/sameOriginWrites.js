'use strict';

/**
 * @fileoverview Refuse cookie-bearing writes from other origins.
 *
 * The member session cookie is `SameSite=Lax`, which a sibling host on the
 * same site (`relay.goon.vc`, `hub.goon.vc`) still gets sent with a form
 * POST, and the server parses form bodies. So a request that changes
 * something (any method but GET, HEAD, OPTIONS) and carries a cookie must
 * come from a page on this origin. Requests without a cookie cannot act as
 * a member and pass through, as do non-browser clients (no `Origin`, no
 * `Sec-Fetch-Site`) and the Hub API paths, which never forward cookies.
 */

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Origin of this request as the browser addressed it.
 * @private
 * @param {Object} req
 * @returns {string|null}
 */
function requestOrigin (req) {
  const headers = req.headers || {};
  const host = String(headers.host || '').trim();
  if (!host) return null;
  const forwarded = typeof headers['x-forwarded-proto'] === 'string' ? headers['x-forwarded-proto'].split(',')[0].trim() : '';
  const proto = forwarded || (req.secure || (req.socket && req.socket.encrypted) ? 'https' : 'http');
  try {
    return new URL(`${proto}://${host}`).origin.toLowerCase();
  } catch (_) {
    return null;
  }
}

/**
 * Whether a request may change state with the cookies it carries.
 * @param {Object} req
 * @returns {boolean}
 */
function sameOriginWriteAllowed (req) {
  const method = String((req && req.method) || 'GET').toUpperCase();
  if (SAFE_METHODS.has(method)) return true;
  const headers = (req && req.headers) || {};
  if (!headers.cookie) return true;
  const site = typeof headers['sec-fetch-site'] === 'string' ? headers['sec-fetch-site'].trim().toLowerCase() : '';
  if (site) return site === 'same-origin' || site === 'none';
  const origin = typeof headers.origin === 'string' ? headers.origin.trim() : '';
  if (!origin) return true;
  let normalized;
  try {
    normalized = new URL(origin).origin.toLowerCase();
  } catch (_) {
    return false;
  }
  return normalized === requestOrigin(req);
}

/**
 * Express middleware refusing cross-origin, cookie-bearing writes with 403.
 * @param {Object} [opts]
 * @param {function(Object): boolean} [opts.exempt] Requests to pass through untouched.
 * @returns {Function}
 */
function createSameOriginWrites (opts = {}) {
  const exempt = typeof opts.exempt === 'function' ? opts.exempt : () => false;
  return (req, res, next) => {
    if (exempt(req) || sameOriginWriteAllowed(req)) return next();
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Cross-origin request refused' }));
  };
}

module.exports = {
  createSameOriginWrites,
  sameOriginWriteAllowed
};
