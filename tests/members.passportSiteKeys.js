'use strict';

// Passport now signs each site in with a key derived for it (@fabric/core
// pairwiseIdentityKey) instead of the account's one key. Members who signed
// in the old way must keep their profiles: these tests seed a store the way
// production holds it before the deploy, restart, and bring members back.

const assert = require('assert');
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const Key = require('@fabric/core/types/key');
const passportCore = require('@fabric/core/types/passport');
const Members = require('../services/members');

const MIGRATION_KEY = '/migrations/passport-site-keys';

function jsonResponse (status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('Members: per-site Passport keys', function () {
  this.timeout(20000);

  let members;
  let server;
  let port;
  let storePath;
  let discordUser = null;
  const origin = () => `http://127.0.0.1:${port}`;
  const accountId = (key) => key.pubkey.slice(2);
  const siteId = (key) => passportCore.pairwiseIdentityKey(key, { origin: origin() }).pubkey.slice(2);

  // Before the deploy: two G00N members with Discord and Passport, one with
  // Passport only, one saved before accounts existed, one with Discord only.
  const withDiscord = new Key();
  const discordFirst = new Key();
  const passportOnly = new Key();
  const preAccounts = new Key();
  const seeded = {};

  function stubFetch (url, opts = {}) {
    if (url === 'https://discord.com/api/v10/oauth2/token') {
      const body = new URLSearchParams(opts.body);
      if (body.get('code') !== 'good-code') return Promise.resolve(jsonResponse(400, { error: 'invalid_grant' }));
      return Promise.resolve(jsonResponse(200, { access_token: 'discord-access' }));
    }
    if (url === 'https://discord.com/api/v10/users/@me') return Promise.resolve(jsonResponse(200, discordUser));
    if (url === 'https://discord.com/api/v10/users/@me/guilds') return Promise.resolve(jsonResponse(200, [{ id: '1190527980120850493' }]));
    return Promise.reject(new TypeError(`unexpected fetch ${url}`));
  }

  function request (pathname, opts = {}) {
    return new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: pathname,
        method: opts.method || 'GET',
        headers: Object.assign({ Accept: 'application/json' }, opts.headers || {})
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (_) {}
          resolve({ status: res.statusCode, headers: res.headers, json });
        });
      });
      req.on('error', reject);
      if (opts.body) req.write(JSON.stringify(opts.body));
      req.end();
    });
  }

  function cookieFrom (res, name = 'goon.member') {
    return ([].concat(res.headers['set-cookie'] || []).find((raw) => raw.startsWith(`${name}=`)) || '').split(';')[0];
  }

  // Passport's answer. `identity: 'main'` is a Passport from before the
  // change, which still signs with the account key.
  async function passport (signer, opts = {}) {
    const start = await request('/services/members/passport/challenges', { method: 'POST' });
    assert.strictEqual(start.status, 200, JSON.stringify(start.json));
    const read = passportCore.readChallenge(start.json.challenge);
    const binding = cookieFrom(start, 'goon.passport');
    const signed = passportCore.signAssertion({
      origin: read.challenge.origin,
      challenge: start.json.challenge,
      signer: 'passport',
      network: 'mainnet',
      identity: opts.identity
    }, signer);
    return request('/services/members/passport', {
      method: 'POST',
      headers: { Origin: origin(), Cookie: [opts.cookie, binding].filter(Boolean).join('; ') },
      body: Object.assign({ assertion: signed.uri }, opts.cookie ? { link: true } : {})
    });
  }

  async function discordLogin (user, cookie) {
    discordUser = user;
    const start = await request(`/services/members/discord${cookie ? '?link=1' : ''}`, { headers: cookie ? { Cookie: cookie } : {} });
    const state = new URL(start.headers.location).searchParams.get('state');
    const oauth = `goon.oauth=${state}`;
    return request(`/services/members/discord/callback?code=good-code&state=${state}`, {
      headers: { Cookie: cookie ? `${cookie}; ${oauth}` : oauth }
    });
  }

  async function restart () {
    await members.stop();
    members.store = null;
    await members.start();
  }

  async function record () {
    return members.store.get(MIGRATION_KEY);
  }

  before(async function () {
    storePath = fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-passport-site-keys-'));
    members = new Members({
      path: storePath,
      fetch: stubFetch,
      loginStarts: { limit: 1000, windowMs: 60 * 1000 },
      discord: {
        clientId: 'client-id',
        clientSecret: 'client-secret',
        redirectUri: 'https://goon.vc/services/members/discord/callback',
        guildId: '1190527980120850493'
      }
    });
    await members.start();
    const mw = members.middleware();
    server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        if (chunks.length) req.body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        mw(req, res, () => { res.statusCode = 418; res.end(); });
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
  });

  after(async function () {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (members) await members.stop();
    fs.rmSync(storePath, { recursive: true, force: true });
  });

  it('marks nobody on a store with no Passport members', async function () {
    const empty = await record();
    assert.ok(empty.at);
    assert.strictEqual(empty.members, 0);
    assert.strictEqual(empty.remaining, 0);
  });

  it('marks every member who signed in with an account key, once, and keeps their keys', async function () {
    // The store as production holds it: Passport signed in with the account key.
    for (const [name, key, discord] of [['withDiscord', withDiscord, '700000001'], ['discordFirst', discordFirst, '700000002'], ['passportOnly', passportOnly, null]]) {
      let member = await members.memberFor(`fabric:${accountId(key)}`, { create: true, via: 'passport', profile: { pubkeyHex: key.pubkey } });
      if (discord) ({ member } = await members.link(member.id, `discord:${discord}`, { via: 'oauth', profile: { username: name } }));
      seeded[name] = member.id;
    }
    seeded.discordOnly = (await members.memberFor('discord:700000009', { create: true, via: 'oauth', profile: { username: 'discordOnly' } })).id;
    await members.store.set(`/members/fabric:${accountId(preAccounts)}`, {
      id: `fabric:${accountId(preAccounts)}`,
      createdAt: '2026-01-02T00:00:00.000Z',
      provider: 'passport',
      fabric: { id: accountId(preAccounts), pubkeyHex: preAccounts.pubkey },
      displayName: 'Before Accounts'
    });
    await members.store.remove(MIGRATION_KEY);

    await restart();
    const done = await record();
    assert.ok(done.at);
    assert.strictEqual(done.members, 4, 'two with Discord, one Passport only, one saved before accounts');
    assert.strictEqual(done.withDiscord, 2);
    assert.strictEqual(done.passportOnly, 2);
    assert.strictEqual(done.remaining, 4);

    for (const name of ['withDiscord', 'discordFirst', 'passportOnly']) {
      const member = await members.resolve(seeded[name]);
      assert.ok(member.passportRelink, `${name} is marked`);
      const old = member.accounts.find((account) => account.platform === 'fabric');
      assert.strictEqual(old.profile.accountKey, true);
      assert.strictEqual((await members.resolve(old.key)).id, member.id, 'the old key still finds the member');
    }
    assert.ok((await members.resolve(`fabric:${accountId(preAccounts)}`)).passportRelink, 'a member from before accounts is adopted and marked');
    assert.strictEqual((await members.resolve(seeded.discordOnly)).passportRelink, undefined, 'Discord only: nothing to bring back');

    await restart();
    assert.deepStrictEqual(await record(), done, 'runs once');
    const again = await members.resolve(seeded.withDiscord);
    assert.strictEqual(again.log.filter((entry) => entry.type === 'passport-site-keys').length, 1);
  });

  it('still signs in a Passport that signs with the account key, and keeps the mark', async function () {
    const old = await passport(withDiscord, { identity: 'main' });
    assert.strictEqual(old.status, 200, JSON.stringify(old.json));
    assert.strictEqual(old.json.member.id, seeded.withDiscord);
    assert.strictEqual(old.json.returning, undefined);
    assert.strictEqual(old.json.member.passportRelink, true, 'no site key yet');
  });

  it('brings a member back who signs in with Passport first, through Discord', async function () {
    const signedIn = await passport(withDiscord);
    assert.strictEqual(signedIn.status, 200, JSON.stringify(signedIn.json));
    assert.notStrictEqual(signedIn.json.member.id, seeded.withDiscord, 'the site key is new here');
    assert.strictEqual(signedIn.json.returning, true, 'the page offers Discord to bring the old profile back');
    const cookie = cookieFrom(signedIn);

    const linked = await discordLogin({ id: '700000001', username: 'withDiscord', global_name: 'With Discord' }, cookie);
    assert.strictEqual(linked.headers.location, '/sessions?linked=discord&merged=1');
    const session = await request('/services/members/session', { headers: { Cookie: cookie } });
    assert.strictEqual(session.json.member.id, seeded.withDiscord, 'the original profile survives');
    assert.strictEqual(session.json.member.passportRelink, undefined, 'back');
    assert.strictEqual((await members.resolve(`fabric:${siteId(withDiscord)}`)).id, seeded.withDiscord);
    assert.strictEqual((await members.resolve(`fabric:${accountId(withDiscord)}`)).id, seeded.withDiscord, 'the old key stays linked');
    assert.strictEqual((await record()).remaining, 3);

    const next = await passport(withDiscord);
    assert.strictEqual(next.json.member.id, seeded.withDiscord, 'Passport signs straight in from now on');
    assert.strictEqual(next.json.returning, undefined);
  });

  it('brings a member back who signs in with Discord first, through Passport', async function () {
    const signedIn = await discordLogin({ id: '700000002', username: 'discordFirst', global_name: 'Discord First' });
    assert.strictEqual(signedIn.headers.location, '/sessions?signedIn=discord');
    const cookie = cookieFrom(signedIn);
    const before = await request('/services/members/session', { headers: { Cookie: cookie } });
    assert.strictEqual(before.json.member.id, seeded.discordFirst);
    assert.strictEqual(before.json.member.passportRelink, true, 'the page asks for Passport once');

    const linked = await passport(discordFirst, { cookie });
    assert.strictEqual(linked.status, 200, JSON.stringify(linked.json));
    assert.strictEqual(linked.json.member.id, seeded.discordFirst);
    assert.strictEqual(linked.json.merged, false);
    assert.strictEqual(linked.json.member.passportRelink, undefined);
    assert.strictEqual((await record()).remaining, 2);

    const accounts = await request('/services/members/accounts', { headers: { Cookie: cookie } });
    const labels = accounts.json.accounts.filter((account) => account.platform === 'fabric').map((account) => account.label);
    assert.strictEqual(labels.length, 2);
    assert.strictEqual(labels.filter((label) => /before per-site keys/.test(label)).length, 1, 'the old key is labeled');
  });

  it('stops calling a new key a returning member once everyone is back', async function () {
    assert.strictEqual((await passport(new Key())).json.returning, true, 'two Passport-only members are still out');
    await members.store.set(MIGRATION_KEY, Object.assign({}, await record(), { remaining: 0 }));
    await restart();
    const stranger = await passport(new Key());
    assert.strictEqual(stranger.status, 200, JSON.stringify(stranger.json));
    assert.strictEqual(stranger.json.returning, undefined, 'a new member is just new');
  });
});
