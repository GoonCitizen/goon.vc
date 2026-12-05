'use strict';

/**
 * @fileoverview The `Content-Security-Policy` for the built SPA document.
 *
 * Scripts may come from this origin, or be one of the document's own inline
 * scripts, allowed by SHA-256 hash. So an injected `<script>`, event-handler
 * attribute or `javascript:` URL does not run. Forms may post to this origin
 * and to the origins of the document's own absolute form actions (the
 * squadron application's Google Form). Fonts come only from this origin
 * (`assets/fonts`). No plugins, no `<base>`, and no framing. The hashes
 * are read from the document itself, so a rebuild cannot leave the policy
 * stale.
 */

const crypto = require('crypto');

const INLINE_SCRIPT = /<script(\s[^>]*)?>([\s\S]*?)<\/script\s*>/gi;
const FORM_ACTION = /<form\b[^>]*\baction\s*=\s*"([^"]*)"/gi;

/**
 * `'sha256-…'` sources for every inline script, in document order.
 * @param {string} html
 * @returns {Array<string>}
 */
function inlineScriptHashes (html) {
  const out = [];
  const text = String(html || '');
  let match;
  INLINE_SCRIPT.lastIndex = 0;
  while ((match = INLINE_SCRIPT.exec(text))) {
    const attributes = match[1] || '';
    if (/\bsrc\s*=/i.test(attributes)) continue;
    if (/\btype\s*=\s*["']?application\/(ld\+)?json/i.test(attributes)) continue;
    const source = `'sha256-${crypto.createHash('sha256').update(match[2], 'utf8').digest('base64')}'`;
    if (!out.includes(source)) out.push(source);
  }
  return out;
}

/**
 * Origins of the document's absolute form actions.
 * @param {string} html
 * @returns {Array<string>}
 */
function formActionOrigins (html) {
  const out = [];
  const text = String(html || '');
  let match;
  FORM_ACTION.lastIndex = 0;
  while ((match = FORM_ACTION.exec(text))) {
    const action = match[1].replace(/&amp;/g, '&');
    if (!/^https:\/\//i.test(action)) continue;
    let origin;
    try {
      origin = new URL(action).origin;
    } catch (_) {
      continue;
    }
    if (!out.includes(origin)) out.push(origin);
  }
  return out;
}

/**
 * The policy header for one built document.
 * @param {string} html
 * @returns {string}
 */
function documentPolicy (html) {
  return [
    ['script-src', "'self'", ...inlineScriptHashes(html)],
    ['font-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'none'"],
    ['form-action', "'self'", ...formActionOrigins(html)],
    ['frame-ancestors', "'none'"]
  ].map((directive) => directive.join(' ')).join('; ');
}

module.exports = {
  documentPolicy,
  formActionOrigins,
  inlineScriptHashes
};
