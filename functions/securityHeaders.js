'use strict';

/**
 * @fileoverview Response headers every goon.vc response carries, whether or
 * not a proxy sits in front (production Caddy adds the same `nosniff`, plus
 * HSTS, which belongs to whatever terminates TLS).
 *
 * `X-Content-Type-Options: nosniff` keeps a browser from running a response
 * as a script or stylesheet unless it is labeled as one. `X-Powered-By` is
 * removed just before the headers are written, because `@fabric/http` sets
 * it in its own middleware after this one runs.
 */

/**
 * Express middleware for the headers above. Mount it ahead of the server's
 * own middleware and `express.static`, so static files get them too.
 * @returns {Function}
 */
function createSecurityHeaders () {
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const writeHead = res.writeHead;
    res.writeHead = function writeHeadWithoutPoweredBy (...args) {
      if (!this.headersSent) this.removeHeader('X-Powered-By');
      return writeHead.apply(this, args);
    };
    next();
  };
}

module.exports = {
  createSecurityHeaders
};
