'use strict';

// `npm test` must never write to a live install's stores/. @fabric/core's Peer
// keeps its peer list in stores/hub/peers unless NODE_ENV is `test`, and the
// guides run `npm test` on the production host right before `npm start`.
process.env.NODE_ENV = 'test';

module.exports = {};
