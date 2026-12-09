'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const refresh = require('../functions/hangarRefresh');

const GUILD = '1190527980120850493';

describe('Hangar refresh (update after IAE)', function () {
  const contract = refresh.load();

  it('asks the home server once per round, and leaves since unset', function () {
    assert.strictEqual(contract.guildId, GUILD);
    assert.strictEqual(contract.title, 'Update your hangar');
    assert.strictEqual(contract.since, null, 'unset: an import does not excuse a member');
    assert.strictEqual(contract.script, 'hangar-import');
    const draft = refresh.draft(contract);
    assert.deepStrictEqual(draft.owner, { kind: 'staff' });
    assert.deepStrictEqual(draft.content, { type: 'script', script: 'hangar-import', text: contract.message });
    assert.deepStrictEqual(draft.filter, { platforms: ['discord'], guilds: [GUILD] });
    assert.strictEqual(refresh.cutoff(contract), null);
    assert.strictEqual(refresh.current(contract, '2026-11-20T00:00:00.000Z'), false);
    assert.ok(contract.message.length <= 1800, 'fits a campaign message');
    assert.match(contract.message, /IAE is wrapping up/);
    assert.match(contract.message, /\/hangar import/);
    assert.match(contract.message, /\*\*Start\*\*/);
  });

  it('treats an import on or after since as current, and a missing import as not', function () {
    const dated = Object.assign({}, contract, { since: '2026-11-01T00:00:00.000Z' });
    assert.strictEqual(refresh.current(dated, '2026-11-01T00:00:00.000Z'), true);
    assert.strictEqual(refresh.current(dated, '2026-11-20T08:00:00.000Z'), true);
    assert.strictEqual(refresh.current(dated, '2026-10-31T23:59:59.000Z'), false);
    assert.strictEqual(refresh.current(dated, null), false);
    assert.strictEqual(refresh.current(dated, 'not-a-date'), false);
    assert.strictEqual(refresh.cutoff({ since: 'nope' }), null);
    assert.strictEqual(refresh.current({ since: 'nope' }, '2026-11-20T00:00:00.000Z'), false);
  });

  it('orders the due list never-imported first, then oldest, and slices at the cap', function () {
    const dated = { since: '2026-11-01T00:00:00.000Z' };
    const people = [
      { target: 'discord/users/stale', importedAt: '2026-10-15T00:00:00.000Z' },
      { target: 'discord/users/current', importedAt: '2026-11-02T00:00:00.000Z' },
      { target: 'discord/users/nova', importedAt: null },
      { target: 'discord/users/old', importedAt: '2026-09-01T00:00:00.000Z' },
      { target: 'discord/users/asked', importedAt: null }
    ];
    const picked = refresh.select(dated, people, ['discord/users/asked'], 2);
    assert.deepStrictEqual(picked.due.map((person) => person.target), ['discord/users/nova', 'discord/users/old']);
    assert.deepStrictEqual([picked.waiting, picked.current, picked.asked], [1, 1, 1]);
    assert.deepStrictEqual(refresh.select(dated, people, new Set(['discord/users/asked'])).due.map((person) => person.target), [
      'discord/users/nova', 'discord/users/old', 'discord/users/stale'
    ]);
    assert.deepStrictEqual(refresh.order([
      { target: 'b', importedAt: null },
      { target: 'a', importedAt: null }
    ]).map((person) => person.target), ['a', 'b']);
  });

  it('labels a staging line and skips notes the preview did not keep', function () {
    assert.strictEqual(refresh.label('Nova', null), 'Nova — never');
    assert.strictEqual(refresh.label('Old', '2026-09-01T15:00:00.000Z'), 'Old — synced 2026-09-01');
    const notes = [
      { name: 'Nova', importedAt: null },
      { name: 'Old', importedAt: '2026-09-01T00:00:00.000Z' },
      { name: 'Stale', importedAt: '2026-10-15T00:00:00.000Z' }
    ];
    assert.deepStrictEqual(refresh.lines(notes, ['Nova', 'Old']), ['Nova — never', 'Old — synced 2026-09-01']);
  });

  it('counts a member as asked by any refresh delivery but a cancelled one', function () {
    const campaigns = [
      { id: 'aaaaaaaaaaaa', title: contract.title },
      { id: 'bbbbbbbbbbbb', title: contract.title },
      { id: 'cccccccccccc', title: 'Welcome: join PERMAFLEET' }
    ];
    const deliveries = {
      aaaaaaaaaaaa: { 'discord/users/1': { status: 'sent' }, 'discord/users/2': { status: 'closed' }, 'discord/users/3': { status: 'cancelled' } },
      bbbbbbbbbbbb: { 'discord/users/4': { status: 'pending' }, 'discord/users/5': { status: 'failed' } },
      cccccccccccc: { 'discord/users/6': { status: 'sent' } }
    };
    assert.deepStrictEqual([...refresh.reached(contract, campaigns, deliveries)].sort(), ['discord/users/1', 'discord/users/2', 'discord/users/4', 'discord/users/5']);
    assert.strictEqual(refresh.reached(contract, campaigns, undefined).size, 0);
  });

  it('opens the walkthrough by asking whether Hangar Export is already installed', function () {
    const file = path.join(__dirname, '../contracts/scripts', `${contract.script}.json`);
    const script = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(script.id, 'hangar-import');
    assert.strictEqual(script.start, 'ready');
    assert.deepStrictEqual(script.steps.ready.next, [
      { when: { 'answers.ready': 'yes' }, goto: 'export' },
      { goto: 'intro' }
    ]);
    assert.deepStrictEqual(script.steps.ready.input.options.map((option) => option.label), ['Yes, I can export', 'No, walk me through it']);
    assert.strictEqual(script.steps.intro.next, 'browser');
    assert.ok(!script.requires, '/goon campaign may still offer the walkthrough');
    assert.deepStrictEqual(script.onComplete, [{ action: 'record' }]);
  });
});
