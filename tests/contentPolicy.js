'use strict';

const assert = require('assert');
const crypto = require('crypto');
const { documentPolicy, formActionOrigins, inlineScriptHashes } = require('../functions/contentPolicy');

const hash = (text) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;

describe('contentPolicy', function () {
  it('hashes inline scripts, once each, and skips external and JSON scripts', function () {
    const html = '<script>a()</script><script type="text/javascript">\nb();\n</script><script src="/x.js" defer></script>'
      + '<script type="application/ld+json">{"x":1}</script><script>a()</script>';
    assert.deepStrictEqual(inlineScriptHashes(html), [hash('a()'), hash('\nb();\n')]);
  });

  it('allows only absolute https form actions, by origin', function () {
    const html = '<form action="/local"></form><form method="POST" action="https://docs.google.com/forms/d/e/x/formResponse?a=1&amp;b=2"></form>'
      + '<form action="http://plain.example/"></form><form action="javascript:alert(1)"></form><form action="https://docs.google.com/other"></form>';
    assert.deepStrictEqual(formActionOrigins(html), ['https://docs.google.com']);
  });

  it('builds one strict policy', function () {
    const policy = documentPolicy('<script>go()</script><form action="https://docs.google.com/f"></form>');
    assert.strictEqual(policy, `script-src 'self' ${hash('go()')}; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self' https://docs.google.com; frame-ancestors 'none'`);
  });

  it('matches the built document', function () {
    const fs = require('fs');
    const path = require('path');
    const html = fs.readFileSync(path.join(__dirname, '..', 'assets', 'index.html'), 'utf8');
    const policy = documentPolicy(html);
    assert.ok(!/\son[a-z]+="/i.test(html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<meta[^>]*>/gi, '')), 'no inline event handlers, which no hash can allow');
    assert.ok(policy.split('; ')[0].split(' ').length > 2, 'the built page has hashed inline scripts');
  });
});
