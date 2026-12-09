'use strict';

const assert = require('assert');
const {
  AURA_AGENT_ID,
  askSensemaker,
  clipDiscord
} = require('../functions/sensemakerAgent');

function response (status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
  };
}

describe('sensemaker agent', function () {
  it('asks the configured agent and returns its answer', async function () {
    const calls = [];
    const answer = await askSensemaker({
      origin: 'https://sensemaker.io/',
      agentId: AURA_AGENT_ID,
      prompt: '  Where is the schedule?  ',
      fetch: async (url, opts) => {
        calls.push({ url, opts, body: JSON.parse(opts.body) });
        return response(200, { choices: [{ message: { content: '  On the week board.  ' } }] });
      }
    });
    assert.strictEqual(answer, 'On the week board.');
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].url, 'https://sensemaker.io/v1/chat/completions');
    assert.strictEqual(calls[0].opts.method, 'POST');
    assert.deepStrictEqual(calls[0].body, {
      agent: AURA_AGENT_ID,
      messages: [{ role: 'user', content: 'Where is the schedule?' }]
    });
    assert.strictEqual(calls[0].opts.headers.Authorization, undefined);
    assert.ok(calls[0].opts.signal);
  });

  it('sends a bearer token when one is configured', async function () {
    let authorization;
    await askSensemaker({
      agentId: AURA_AGENT_ID,
      prompt: 'Hello',
      token: 'stage-token',
      fetch: async (url, opts) => {
        authorization = opts.headers.Authorization;
        return response(200, { choices: [{ message: { content: 'Hi' } }] });
      }
    });
    assert.strictEqual(authorization, 'Bearer stage-token');
  });

  it('refuses a missing agent, an empty prompt, and an empty answer', async function () {
    await assert.rejects(askSensemaker({ prompt: 'Hi', fetch: async () => response(200, {}) }), { status: 400 });
    await assert.rejects(askSensemaker({ agentId: AURA_AGENT_ID, prompt: '   ', fetch: async () => response(200, {}) }), { status: 400 });
    await assert.rejects(askSensemaker({
      agentId: AURA_AGENT_ID,
      prompt: 'Hi',
      fetch: async () => response(503, { error: { message: 'down' } })
    }), { status: 503 });
    await assert.rejects(askSensemaker({
      agentId: AURA_AGENT_ID,
      prompt: 'Hi',
      fetch: async () => response(200, { choices: [{ message: { content: '  ' } }] })
    }), { status: 502 });
  });

  it('clips an answer to a Discord message', function () {
    assert.strictEqual(clipDiscord('  short  '), 'short');
    assert.strictEqual(clipDiscord('abcdef', 4), 'abc…');
  });
});
