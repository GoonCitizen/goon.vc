'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isModerator, officerOrgs, createViewer } = require('../functions/moderators');
const Tournaments = require('../services/tournaments');
const Leagues = require('../services/leagues');

const ROSTER = { organizations: [{ symbol: 'G00N', officers: ['discord:11111111'] }, { symbol: 'TRDE', officers: ['discord:22222222'] }] };
const ADMINS = [{ discord: '99999999' }];

function member (accounts, review) {
  return {
    id: 'm1',
    displayName: 'Pilot',
    accounts: accounts.map((key) => ({ key, platform: key.split(':')[0], id: key.split(':')[1] })),
    review: review || null
  };
}

function call (service, method, url, body, viewer) {
  return new Promise((resolve) => {
    const res = {
      headersSent: false,
      statusCode: 200,
      setHeader () {},
      end (data) { resolve({ status: this.statusCode, body: JSON.parse(data) }); }
    };
    const req = { method, url, path: url, body: body || {}, headers: {}, socket: { remoteAddress: '203.0.113.9' }, viewer };
    service.middleware()(req, res, () => resolve({ status: 'next' }));
  });
}

const VIEWERS = {
  anonymous: { signedIn: false },
  pilot: { signedIn: true, name: 'Pilot', moderator: false, discord: true },
  passport: { signedIn: true, name: 'Keyholder', moderator: false, discord: false },
  officer: { signedIn: true, name: 'Officer', moderator: true }
};

describe('moderators', function () {
  it('are operators and PERMAFLEET officers on record, by any linked account', function () {
    assert.deepStrictEqual(officerOrgs(ROSTER, member(['fabric:abc', 'discord:22222222'])), ['TRDE']);
    assert.strictEqual(isModerator({ member: member(['discord:11111111']), via: 'discord' }, { roster: ROSTER, admins: ADMINS }), true);
    assert.strictEqual(isModerator({ member: member(['discord:99999999']), via: 'passport' }, { roster: ROSTER, admins: ADMINS }), true, 'an operator');
    assert.strictEqual(isModerator({ member: member(['discord:33333333']), via: 'discord' }, { roster: ROSTER, admins: ADMINS }), false, 'a member');
    assert.strictEqual(isModerator(null, { roster: ROSTER }), false);
  });

  it('are not officers waiting for review, turned away, or on a claim-link session', function () {
    const options = { roster: ROSTER, admins: ADMINS };
    assert.strictEqual(isModerator({ member: member(['discord:11111111'], { status: 'pending' }), via: 'discord' }, options), false);
    assert.strictEqual(isModerator({ member: member(['discord:11111111'], { status: 'denied' }), via: 'discord' }, options), false);
    assert.strictEqual(isModerator({ member: member(['discord:11111111'], { status: 'approved' }), via: 'discord' }, options), true);
    assert.strictEqual(isModerator({ member: member(['discord:11111111']), via: 'rsi-link' }, options), false);
  });

  it('build a viewer hook from the signed-in member', async function () {
    const members = { currentMember: async (req) => req.current || null };
    const viewer = createViewer({ members, admins: ADMINS, roster: () => ROSTER });
    assert.deepStrictEqual(await viewer({}), { signedIn: false, name: null, moderator: false, discord: false });
    assert.deepStrictEqual(await viewer({ current: { member: member(['discord:11111111']), via: 'discord' } }), { signedIn: true, name: 'Pilot', moderator: true, discord: true });
    assert.deepStrictEqual(await viewer({ current: { member: member(['discord:33333333']), via: 'discord' } }), { signedIn: true, name: 'Pilot', moderator: false, discord: true });
    assert.strictEqual((await viewer({ current: { member: member(['fabric:abc']), via: 'passport' } })).discord, false, 'no Discord linked');
  });
});

describe('tournaments and leagues with sign-in', function () {
  let dir;
  let tournaments;
  let leagues;

  beforeEach(async function () {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-moderators-'));
    const viewer = async (req) => req.viewer;
    tournaments = new Tournaments({ path: path.join(dir, 'tournaments'), viewer });
    leagues = new Leagues({ path: path.join(dir, 'leagues'), viewer, defaults: [] });
    await tournaments.start();
    await leagues.start();
  });

  afterEach(async function () {
    await tournaments.stop();
    await leagues.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('let anyone watch a tournament, members run it, and officers moderate it', async function () {
    const input = { name: 'Cup', format: 'single-elimination', bestOf: 1, startsAt: '2026-10-18T01:00:00Z', timeZone: 'UTC', players: ['A', 'B', 'C', 'D'] };
    assert.strictEqual((await call(tournaments, 'POST', '/services/tournaments', input, VIEWERS.anonymous)).status, 401);
    const created = await call(tournaments, 'POST', '/services/tournaments', input, VIEWERS.pilot);
    assert.strictEqual(created.status, 201);
    assert.strictEqual(created.body.log[0].by, 'Pilot', 'the change log names the member');
    const record = `/services/tournaments/${created.body.seriesId}/${created.body.slug}`;
    const watched = await call(tournaments, 'GET', record, null, VIEWERS.anonymous);
    assert.strictEqual(watched.status, 200);
    assert.deepStrictEqual(watched.body.viewer, { signedIn: false, moderator: false });

    const match = 'W1-1';
    const game = await call(tournaments, 'POST', `${record}/games`, { match, side: 0 }, VIEWERS.pilot);
    assert.strictEqual(game.status, 200);
    assert.strictEqual((await call(tournaments, 'POST', `${record}/players`, { name: 'E' }, VIEWERS.anonymous)).status, 401);
    assert.strictEqual((await call(tournaments, 'POST', `${record}/undo`, { match }, VIEWERS.pilot)).status, 403);
    assert.strictEqual((await call(tournaments, 'POST', `${record}/forfeits`, { match: 'W1-2', side: 0 }, VIEWERS.pilot)).status, 403);
    assert.strictEqual((await call(tournaments, 'POST', `${record}/unlock`, { password: 'x' }, VIEWERS.pilot)).status, 403);
    const undone = await call(tournaments, 'POST', `${record}/undo`, { match }, VIEWERS.officer);
    assert.strictEqual(undone.status, 200);
    assert.strictEqual(undone.body.viewer.moderator, true);
    assert.strictEqual((await call(tournaments, 'POST', `${record}/forfeits`, { match: 'W1-2', side: 0 }, VIEWERS.officer)).status, 200);
  });

  it('let Discord-linked members log duels, and officers void and edit them, edit the league, and start seasons', async function () {
    const input = { name: 'Ladder', kind: 'seasonal', bestOf: 1 };
    assert.strictEqual((await call(leagues, 'POST', '/services/leagues', input, VIEWERS.anonymous)).status, 401);
    assert.strictEqual((await call(leagues, 'POST', '/services/leagues', input, VIEWERS.pilot)).status, 201);
    const api = '/services/leagues/ladder';
    assert.strictEqual((await call(leagues, 'POST', `${api}/players`, { name: 'C' }, VIEWERS.pilot)).status, 200);
    const refused = await call(leagues, 'POST', `${api}/duels`, { winner: 'A', loser: 'B', bestOf: 1, score: [1, 0] }, VIEWERS.passport);
    assert.strictEqual(refused.status, 403, 'a member without Discord links it first');
    assert.match(refused.body.error, /Link your Discord account/);
    assert.strictEqual((await call(leagues, 'GET', api, null, VIEWERS.passport)).body.viewer.discord, false);
    const duel = await call(leagues, 'POST', `${api}/duels`, { winner: 'A', loser: 'B', bestOf: 1, score: [1, 0] }, VIEWERS.pilot);
    assert.strictEqual(duel.status, 201);
    assert.strictEqual(duel.body.viewer.discord, true);
    assert.strictEqual((await call(leagues, 'POST', `${api}/duels`, { winner: 'B', loser: 'A', bestOf: 1, score: [1, 0] }, VIEWERS.officer)).status, 201);
    const id = duel.body.duels[0].id;
    assert.strictEqual((await call(leagues, 'POST', `${api}/duels`, { winner: 'A', loser: 'B', bestOf: 1, score: [1, 0] }, VIEWERS.anonymous)).status, 401);
    for (const [method, url, body] of [
      ['POST', `${api}/duels/${id}/void`, {}],
      ['POST', `${api}/duels/${id}/restore`, {}],
      ['PATCH', `${api}/duels/${id}`, { note: 'x' }],
      ['PATCH', api, { tagline: 'x' }],
      ['POST', `${api}/seasons`, {}],
      ['POST', `${api}/unlock`, { password: 'x' }]
    ]) {
      assert.strictEqual((await call(leagues, method, url, body, VIEWERS.pilot)).status, 403, `${method} ${url}`);
    }
    const voided = await call(leagues, 'POST', `${api}/duels/${id}/void`, { reason: 'wrong pilot' }, VIEWERS.officer);
    assert.strictEqual(voided.status, 200);
    assert.strictEqual(voided.body.duels[0].voided.by, 'Officer');
    assert.strictEqual((await call(leagues, 'PATCH', api, { tagline: 'Fridays' }, VIEWERS.officer)).body.tagline, 'Fridays');
    assert.strictEqual((await call(leagues, 'GET', api, null, VIEWERS.anonymous)).body.viewer.signedIn, false);
  });
});
