'use strict';

/** Public Sensemaker the goon.vc bot asks. */
const DEFAULT_ORIGIN = 'https://sensemaker.io';

/**
 * AURA, the assistant created on the public instance.
 * `GOON_AGENT_ID` names a different agent.
 */
const AURA_AGENT_ID = '76133c0234b2f7d658506b797e0f3b761da7acc95de888b8bbdc65da52e5d73a';

const DEFAULT_TIMEOUT_MS = 45000;
const DISCORD_LIMIT = 1900;

/**
 * Keep a reply inside Discord's message limit.
 * @param {string} text
 * @param {number} [limit]
 * @returns {string}
 */
function clipDiscord (text, limit = DISCORD_LIMIT) {
  const value = String(text || '').trim();
  const max = Number(limit) > 1 ? Number(limit) : DISCORD_LIMIT;
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Ask one agent on sensemaker.io.
 *
 * `POST /v1/chat/completions` with `agent` and no `model` uses that agent's
 * prompt. A bearer token is sent only when one is configured.
 * @param {Object} opts
 * @param {string} opts.agentId
 * @param {string} opts.prompt
 * @param {string} [opts.origin]
 * @param {string} [opts.token]
 * @param {Array} [opts.messages]
 * @param {Function} [opts.fetch]
 * @param {number} [opts.timeoutMs]
 * @returns {Promise<string>} the assistant's answer
 */
async function askSensemaker (opts = {}) {
  const origin = String(opts.origin || DEFAULT_ORIGIN).replace(/\/$/, '');
  const agentId = String(opts.agentId || '').trim();
  const prompt = String(opts.prompt || '').trim();
  if (!agentId) throw Object.assign(new Error('No agent is configured.'), { status: 400 });
  if (!prompt) throw Object.assign(new Error('Ask something after /agent.'), { status: 400 });

  const messages = Array.isArray(opts.messages) && opts.messages.length
    ? opts.messages
    : [{ role: 'user', content: prompt }];
  const fetchImpl = opts.fetch || ((...args) => fetch(...args));
  const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : DEFAULT_TIMEOUT_MS;
  const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
  const token = String(opts.token || '').trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${origin}/v1/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ agent: agentId, messages }),
      signal: controller.signal
    });
    const text = typeof res.text === 'function' ? await res.text() : '';
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch (_) { body = null; }
    if (!res.ok) {
      throw Object.assign(new Error(`Sensemaker answered ${res.status}.`), { status: res.status || 502 });
    }
    const content = body && body.choices && body.choices[0] && body.choices[0].message
      ? body.choices[0].message.content
      : null;
    if (typeof content !== 'string' || !content.trim()) {
      throw Object.assign(new Error('Sensemaker sent an empty answer.'), { status: 502 });
    }
    return content.trim();
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  AURA_AGENT_ID,
  DEFAULT_ORIGIN,
  DEFAULT_TIMEOUT_MS,
  DISCORD_LIMIT,
  askSensemaker,
  clipDiscord
};
