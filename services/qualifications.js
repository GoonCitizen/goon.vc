'use strict';

/**
 * Qualification tests, graded here so a pass means something. A session
 * draws `count` questions from `contracts/qualifications.json` and shuffles
 * their choices; the answers never leave the server until the test is graded.
 * Results are kept per goon.vc member, or per Discord account (`discord:<id>`)
 * for someone who has only used the bot, and read back across every account a
 * member holds. Public views carry test names, scores, and dates. Never ids.
 */

const crypto = require('crypto');
const EventEmitter = require('events');
const Store = require('@fabric/core/types/store');
const startStore = require('../functions/startStore');
const QualificationsPage = require('../components/QualificationsPage');

const BASE = '/services/qualifications';
const SESSION_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 2000;
const HISTORY = 10;

function fail (status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function shuffle (list, random = Math.random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

class Qualifications extends EventEmitter {
  /**
   * @param {Object} [settings]
   * @param {string} [settings.path] Fabric Store directory.
   * @param {Object} [settings.data] Contract (tests); default `contracts/qualifications.json`.
   * @param {Object} [settings.members] `Members`, for web sign-in and account rollup.
   * @param {Function} [settings.random] (tests)
   * @param {Function} [settings.now] (tests)
   */
  constructor (settings = {}) {
    super();
    this.settings = Object.assign({
      path: './stores/qualifications',
      data: null,
      members: null,
      random: Math.random,
      now: () => Date.now()
    }, settings);
    this.tests = QualificationsPage.load(this.settings.data).tests.filter((test) => test.questions.length);
    this.sessions = new Map();
    this.store = null;
    this._queue = Promise.resolve();
  }

  async start () {
    this.store = new Store({ name: 'GOON.VC:qualifications', path: this.settings.path, persistent: true, verbosity: 1 });
    await startStore(this.store);
    return this;
  }

  async stop () {
    if (this.store && typeof this.store.stop === 'function') await this.store.stop().catch(() => {});
    this.store = null;
    return this;
  }

  _exclusive (fn) {
    const run = this._queue.then(fn, fn);
    this._queue = run.catch(() => {});
    return run;
  }

  test (id) {
    return this.tests.find((test) => test.id === id) || null;
  }

  /** `[{ id, name, unit, tagline, count }]` */
  list () {
    return this.tests.map((test) => ({ id: test.id, name: test.name, unit: test.unit || null, tagline: test.tagline || null, count: Math.min(test.count || 10, test.questions.length), pass: test.pass || 0.8 }));
  }

  _sweep () {
    const now = this.settings.now();
    for (const [id, session] of this.sessions) if (session.expiresAt <= now) this.sessions.delete(id);
    while (this.sessions.size >= MAX_SESSIONS) this.sessions.delete(this.sessions.keys().next().value);
  }

  /**
   * Start a test for one taker.
   * @param {string} testId
   * @param {string} taker A member id or an account key (`discord:<id>`).
   * @returns {{ id: string, test: Object, questions: Array<{ q: string, choices: string[] }> }}
   */
  begin (testId, taker) {
    const test = this.test(testId);
    if (!test) throw fail(404, 'No such test.');
    if (!taker) throw fail(401, 'Sign in first.');
    this._sweep();
    const random = this.settings.random;
    const picked = shuffle(test.questions, random).slice(0, Math.min(test.count || 10, test.questions.length)).map((question) => {
      const order = shuffle(question.choices.map((_, i) => i), random);
      return { q: question.q, choices: order.map((i) => question.choices[i]), answer: order.indexOf(question.answer), why: question.why || null };
    });
    const id = crypto.randomBytes(8).toString('hex');
    const session = { id, test: test.id, taker, questions: picked, answers: [], startedAt: this.settings.now(), expiresAt: this.settings.now() + SESSION_MS };
    this.sessions.set(id, session);
    return { id, test: this.list().find((entry) => entry.id === test.id), questions: picked.map(({ q, choices }) => ({ q, choices })) };
  }

  _session (id, taker) {
    const session = this.sessions.get(String(id || ''));
    if (!session || session.expiresAt <= this.settings.now()) throw fail(410, 'That test has expired. Start a new one.');
    if (session.taker !== taker) throw fail(403, 'That test belongs to someone else.');
    return session;
  }

  /** One answer at a time (Discord). Returns `{ done, index, result? }`. */
  async answerOne (id, taker, choice) {
    const session = this._session(id, taker);
    const index = session.answers.length;
    if (index >= session.questions.length) throw fail(409, 'That test is already graded.');
    session.answers.push(Number(choice));
    if (session.answers.length < session.questions.length) return { done: false, index: index + 1, session };
    return { done: true, index: index + 1, session, result: await this._grade(session) };
  }

  /** Every answer at once (web). */
  async submit (id, taker, answers) {
    const session = this._session(id, taker);
    if (session.answers.length) throw fail(409, 'That test is already graded.');
    if (!Array.isArray(answers)) throw fail(400, 'Send `answers` as a list.');
    session.answers = session.questions.map((_, n) => (Number.isInteger(answers[n]) ? answers[n] : -1));
    return this._grade(session);
  }

  async _grade (session) {
    this.sessions.delete(session.id);
    const test = this.test(session.test);
    const total = session.questions.length;
    const marks = session.questions.map((question, n) => ({ right: session.answers[n] === question.answer, answer: question.answer, picked: session.answers[n], why: question.why }));
    const right = marks.filter((mark) => mark.right).length;
    const passed = right >= Math.ceil((test.pass || 0.8) * total);
    await this.record(session.taker, test.id, right, total, passed);
    return { test: test.id, name: test.name, right, total, passed, marks };
  }

  async record (taker, testId, right, total, passed) {
    return this._exclusive(async () => {
      const key = `/results/${taker}`;
      const record = (await this.store.get(key).catch(() => null)) || { tests: {} };
      const at = new Date(this.settings.now()).toISOString();
      const entry = record.tests[testId] || { attempts: 0, best: 0, total, passedAt: null, history: [] };
      entry.attempts += 1;
      entry.total = total;
      entry.best = Math.max(entry.best, right);
      entry.last = { right, total, passed, at };
      if (passed && !entry.passedAt) entry.passedAt = at;
      entry.history = [...(entry.history || []), { right, total, passed, at }].slice(-HISTORY);
      record.tests[testId] = entry;
      await this.store.set(key, record);
      this.emit('log', 'QUALIFICATIONS', `${testId}: ${right}/${total}${passed ? ' passed' : ''}`);
      return entry;
    });
  }

  /**
   * Results for a member (every linked account) or a bare account key.
   * @param {Object|string} who A member record, or a member id / account key.
   * @returns {Promise<Array<{ id, name, unit, passed, passedAt, best, total, attempts, lastAt }>>}
   */
  async results (who) {
    const keys = typeof who === 'string'
      ? [who]
      : [who && who.id, ...(((who && who.accounts) || []).map((account) => account.key))].filter(Boolean);
    const merged = {};
    for (const key of keys) {
      const record = await this.store.get(`/results/${key}`).catch(() => null);
      for (const [id, entry] of Object.entries((record && record.tests) || {})) {
        const prev = merged[id];
        merged[id] = !prev ? Object.assign({}, entry) : {
          attempts: prev.attempts + entry.attempts,
          best: Math.max(prev.best, entry.best),
          total: entry.total || prev.total,
          passedAt: [prev.passedAt, entry.passedAt].filter(Boolean).sort()[0] || null,
          last: [prev.last, entry.last].filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0] || null
        };
      }
    }
    return this.tests.filter((test) => merged[test.id]).map((test) => {
      const entry = merged[test.id];
      return { id: test.id, name: test.name, unit: test.unit || null, passed: !!entry.passedAt, passedAt: entry.passedAt, best: entry.best, total: entry.total, attempts: entry.attempts, lastAt: entry.last ? entry.last.at : null };
    });
  }

  middleware () {
    return (req, res, next) => {
      const pathname = String(req.path || '').replace(/\/+$/, '');
      if (pathname !== BASE && !pathname.startsWith(`${BASE}/`)) return next();
      const method = String(req.method || 'GET').toUpperCase();
      const parts = pathname.slice(BASE.length).split('/').filter(Boolean);
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const send = (status, payload) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(payload));
      };
      const members = this.settings.members;
      Promise.resolve(members && members.currentMember(req)).then(async (current) => {
        const member = current && current.member;
        if (!parts.length && method === 'GET') return send(200, { ok: true, tests: this.list(), signedIn: !!member });
        if (parts[0] === 'mine' && method === 'GET') {
          if (!member) return send(401, { error: 'Sign in first.' });
          return send(200, { ok: true, results: await this.results(member) });
        }
        if (parts.length === 2 && parts[1] === 'sessions' && method === 'POST') {
          if (!member) return send(401, { error: 'Sign in to record your result.' });
          return send(201, Object.assign({ ok: true }, this.begin(parts[0], member.id)));
        }
        if (parts.length === 2 && parts[0] === 'sessions' && method === 'POST') {
          if (!member) return send(401, { error: 'Sign in first.' });
          return send(200, Object.assign({ ok: true }, await this.submit(parts[1], member.id, body.answers)));
        }
        return send(404, { error: 'Not found' });
      }).catch((error) => {
        if (!error.status || error.status >= 500) this.emit('error', 'QUALIFICATIONS', error.message);
        send(error.status || 500, { error: error.status && error.status < 500 ? error.message : 'Something went wrong.' });
      });
    };
  }
}

Qualifications.BASE = BASE;
module.exports = Qualifications;
