'use strict';

const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const Qualifications = require('../services/qualifications');
const Commands = require('../services/commands');

const KERSA = { id: '111111111111111111', username: 'kersa', globalName: 'Kersa' };
const RAT = { id: '222222222222222222', username: 'ratgrot', globalName: 'Rat' };

function interaction ({ name, strings = {}, users = {}, user = KERSA, customId = null, guildId = null }) {
  const call = {
    commandName: name,
    customId,
    guildId,
    user,
    member: null,
    deferred: false,
    replies: [],
    updates: [],
    deferReply: async () => { call.deferred = true; },
    editReply: async (payload) => { call.replies.push(payload); },
    reply: async (payload) => { call.replies.push(payload); },
    update: async (payload) => { call.updates.push(payload); },
    isAutocomplete: () => false,
    isButton: () => customId !== null,
    isChatInputCommand: () => customId === null,
    options: {
      getString: (key) => (strings[key] === undefined ? null : strings[key]),
      getUser: (key) => users[key] || null,
      getMember: () => null
    }
  };
  return call;
}

describe('Qualifications', function () {
  let dir;
  let quals;
  const member = {
    id: 'aaaaaaaaaaaaaaaa',
    displayName: 'Kersa',
    accounts: [
      { key: `discord:${KERSA.id}`, platform: 'discord', id: KERSA.id },
      { key: 'rsi:Kersa', platform: 'rsi', id: 'Kersa', profile: { displayName: 'Kersa', mainOrgName: 'G00N SQUAD', mainOrgSid: 'G00N' } }
    ]
  };
  const members = {
    memberFor: async (key) => (member.accounts.some((account) => account.key === key) ? member : null),
    claimLink: async () => ({ url: 'https://goon.vc/x' })
  };

  beforeEach(async function () {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goon-qual-'));
    quals = await new Qualifications({ path: dir, members }).start();
  });

  afterEach(async function () {
    await quals.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('draws questions without answers and grades on the server', async function () {
    const session = quals.begin('infantry', member.id);
    assert.strictEqual(session.questions.length, 10);
    assert.ok(session.questions.every((q) => !('answer' in q)), 'answers stay on the server');
    const answers = quals.sessions.get(session.id).questions.map((q) => q.answer);
    const graded = await quals.submit(session.id, member.id, answers);
    assert.deepStrictEqual([graded.right, graded.total, graded.passed], [10, 10, true]);
    await assert.rejects(quals.submit(session.id, member.id, answers), /expired/);
    const results = await quals.results(member);
    assert.strictEqual(results[0].id, 'infantry');
    assert.ok(results[0].passed);
  });

  it('refuses another taker’s session', async function () {
    const session = quals.begin('leadership', member.id);
    await assert.rejects(quals.submit(session.id, 'someone', []), /someone else/);
  });

  it('/qualify runs a test with buttons and /lookup shows it with RSI', async function () {
    const commands = new Commands({ members, qualifications: () => quals, register: false });
    const definition = commands.definitions.find((d) => d.name === 'qualify');
    assert.deepStrictEqual(definition.options[0].choices.map((c) => c.value), ['infantry', 'dogfighting', 'leadership']);

    const start = interaction({ name: 'qualify', strings: { test: 'dogfighting' } });
    await commands.handle(start);
    let card = start.replies[0];
    assert.strictEqual(card.flags, 64);
    for (let n = 0; n < 10; n++) {
      const id = card.components[0].components[0].custom_id.split(':')[1];
      const session = quals.sessions.get(id);
      const press = interaction({ name: null, customId: `qual:${id}:${n}:${session.questions[n].answer}` });
      await commands.handle(press);
      card = press.updates[0];
    }
    assert.match(card.content, /Dogfighting qualification: 10 \/ 10\.\*\* Passed/);

    const look = interaction({ name: 'lookup', users: { user: KERSA }, user: RAT });
    await commands.handle(look);
    const text = look.replies[0].content;
    assert.match(text, /\*\*Kersa\*\*/);
    assert.match(text, /Kersa\]\(<https:\/\/robertsspaceindustries\.com\/en\/citizens\/Kersa>\) · G00N SQUAD \[G00N\]/);
    assert.match(text, /✅ Dogfighting: passed/);
    assert.match(text, /⬜ Infantry: not taken/);
    assert.doesNotMatch(text, /Hangar/, 'ships are only shown to their owner');

    const byHandle = interaction({ name: 'lookup', strings: { handle: 'Kersa' }, user: RAT });
    await commands.handle(byHandle);
    assert.match(byHandle.replies[0].content, /✅ Dogfighting/);

    const stranger = interaction({ name: 'lookup', users: { user: RAT }, user: RAT });
    await commands.handle(stranger);
    assert.match(stranger.replies[0].content, /No RSI handle proven/);
  });
});
