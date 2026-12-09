'use strict';

const crypto = require('crypto');
const Store = require('@fabric/core/types/store');
const startStore = require('../functions/startStore');
const refresh = require('../functions/hangarRefresh');

const PATH = '/services/hangars';
const STATE_KEY = '/hangars/state';
const BY = 'goon.vc hangars';
const OPEN = ['scheduled', 'sending', 'paused'];

function sendJson (res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function errorMessage (error) {
  return error && error.message ? error.message : String(error);
}

/**
 * DMs asking G00N SQUAD members to re-export their RSI hangar
 * (contracts/hangar-refresh.json). Nothing goes out on its own: someone
 * with Manage Server runs `/goon hangars`, which saves the campaign and
 * previews, by name, the members who have not been asked this round and
 * whose latest import is missing or older than `since` (most stale first);
 * Send sends it to exactly those members. Who was asked comes from
 * Doorman's own deliveries, so it never depends on this Store. Stop
 * cancels a round still going out (those members can be asked later).
 */
class HangarRefresh {
  /**
   * @param {Object} [settings]
   * @param {string} [settings.path] Store directory.
   * @param {Object} [settings.community] Community service (its Campaigns plugin sends).
   * @param {Object} [settings.members] Members service (Discord account → goon.vc member).
   * @param {Object} [settings.hangar] Hangar service (latest import).
   * @param {Object} [settings.contract] Hangar-refresh contract (default contracts/hangar-refresh.json).
   * @param {Function} [settings.now] Clock (tests).
   */
  constructor (settings = {}) {
    this.settings = Object.assign({
      path: './stores/hangars',
      community: null,
      members: null,
      hangar: null,
      contract: null,
      now: () => Date.now()
    }, Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined)));
    this.contract = this.settings.contract || refresh.load();
    this.store = null;
    this.state = { lastRunAt: null, lastRunBy: null, lastRun: null, error: null };
    this._skips = new Map();
    this._notes = new Map();
    this._preview = null;
    this._sending = null;
    this._listeners = {};
  }

  on (event, handler) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(handler);
    return this;
  }

  emit (event, ...args) {
    for (const handler of this._listeners[event] || []) {
      try { handler(...args); } catch (_) { /* listener errors stay local */ }
    }
    return this;
  }

  get guildId () {
    return this.contract.guildId ? String(this.contract.guildId) : null;
  }

  get campaigns () {
    const community = this.settings.community;
    return (community && community.campaigns) || null;
  }

  /** Whether a hangar refresh can run here (campaigns on, hangar sync on, contract present). */
  get available () {
    return !!(this.campaigns && this.settings.hangar && this.guildId && this.contract.title && this.contract.script && this.contract.message);
  }

  async start () {
    this.store = new Store({ name: 'GOON.VC:hangars', path: this.settings.path, persistent: true, verbosity: 1 });
    await startStore(this.store);
    const saved = (await this.store.get(STATE_KEY)) || {};
    for (const key of Object.keys(this.state)) if (saved[key] !== undefined) this.state[key] = saved[key];
    const community = this.settings.community;
    if (community && typeof community.narrow === 'function') community.narrow((people, campaign) => this.narrow(people, campaign));
    return this;
  }

  async stop () {
    if (this._sending) await this._sending.catch(() => {});
    if (this.store) await this.store.stop();
    return this;
  }

  _asked () {
    const campaigns = this.campaigns;
    if (!campaigns) return new Set();
    return refresh.reached(this.contract, campaigns.list(), campaigns.content && campaigns.content.deliveries);
  }

  /**
   * Latest import for a Discord audience target, or null when they have no
   * goon.vc member or no hangar on file.
   * @param {string} target `discord/users/<id>`
   * @returns {Promise<string|null>}
   */
  async _importedAt (target) {
    const members = this.settings.members;
    const hangar = this.settings.hangar;
    if (!members || !hangar || typeof members.memberFor !== 'function' || typeof hangar.status !== 'function') return null;
    const id = String(target || '').split('/').pop();
    if (!id) return null;
    let member = null;
    try {
      member = await members.memberFor(`discord:${id}`);
    } catch (_) {
      return null;
    }
    if (!member || !member.id) return null;
    try {
      const status = await hangar.status(member.id);
      return status && status.importedAt ? status.importedAt : null;
    } catch (_) {
      return null;
    }
  }

  /**
   * Keep, for hangar-refresh campaigns, the members who have not been asked
   * this round and whose import is missing or older than `since`, most stale
   * first. Other campaigns pass through untouched. Skips are counted for
   * the preview.
   * @param {Array<Object>} people `{ target, name, … }`
   * @param {Object} campaign `{ id, title }`
   * @returns {Promise<Array<Object>>}
   */
  async narrow (people, campaign) {
    if (!campaign || campaign.title !== this.contract.title) return people;
    const asked = this._asked();
    const skips = { current: 0, asked: 0 };
    const due = [];
    for (const person of people) {
      if (asked.has(person.target)) {
        skips.asked += 1;
        continue;
      }
      const importedAt = await this._importedAt(person.target);
      if (refresh.current(this.contract, importedAt)) {
        skips.current += 1;
        continue;
      }
      due.push(Object.assign({}, person, { importedAt }));
    }
    const ordered = refresh.order(due);
    if (campaign.id) {
      this._skips.set(campaign.id, skips);
      this._notes.set(campaign.id, ordered.map((person) => ({
        name: person.name || 'Unnamed member',
        importedAt: person.importedAt || null
      })));
    }
    return ordered;
  }

  _open () {
    const campaigns = this.campaigns;
    return campaigns ? campaigns.list().filter((campaign) => campaign.title === this.contract.title && OPEN.includes(campaign.status)) : [];
  }

  /**
   * The public status: the cutoff, when a refresh last went out and to how
   * many, how many have been asked this round, and whether any are still
   * going out. No names or ids.
   * @returns {Object}
   */
  status () {
    return {
      available: this.available,
      since: this.contract.since || null,
      lastRunAt: this.state.lastRunAt,
      lastRun: this.state.lastRun ? { reach: this.state.lastRun.reach } : null,
      asked: this._asked().size,
      sending: this._open().length,
      error: this.state.error
    };
  }

  /**
   * What Send would send right now: the message, the members it would
   * reach (name and whether they have a hangar, most stale first), who is
   * skipped, and the questions the Start button opens. Nothing is sent.
   * @returns {Promise<Object>}
   */
  async preview () {
    this._assertAvailable();
    if (this._sending) await this._sending.catch(() => {});
    const { preview, ...counts } = await this._draft();
    const id = crypto.randomBytes(4).toString('hex');
    this._preview = { id, campaign: counts.campaign, preview, reach: counts.reach };
    return Object.assign({
      id,
      status: this.status(),
      title: this.contract.title,
      message: this.contract.message,
      script: this.script()
    }, counts);
  }

  /**
   * The DM script behind Start: its title and the questions it asks.
   * @returns {{ id: string, title: string, questions: Array<{ say: string, options: Array<string>, optional: boolean }> }|null}
   */
  script () {
    const community = this.settings.community;
    const scripts = community && community.scripts;
    const definition = scripts && typeof scripts.definition === 'function' ? scripts.definition(this.contract.script) : null;
    if (!definition) return null;
    const questions = Object.values(definition.steps)
      .filter((step) => step.input && step.input.type !== 'confirm' && step.input.type !== 'none')
      .map((step) => ({
        say: step.say,
        options: (step.input.options || []).map((option) => option.label),
        optional: !!step.input.optional
      }));
    return { id: definition.id, title: definition.title, questions };
  }

  /**
   * Send the last preview to exactly the members it listed who are still
   * due. A preview older than the last `preview()` (or from before a
   * restart) is refused (409).
   * @param {Object} options
   * @param {string} options.preview The preview's `id`.
   * @param {string} [options.by]
   * @param {string} [options.discord] Discord user id of who pressed Send.
   * @returns {Promise<Object>} `{ campaign, reach, status }`
   */
  send ({ preview, by = null, discord = null } = {}) {
    if (!this._sending) {
      this._sending = this._send(preview, by, discord).finally(() => { this._sending = null; });
    }
    return this._sending;
  }

  async _send (preview, by, discord) {
    this._assertAvailable();
    const shown = this._preview;
    if (!shown || !preview || shown.id !== String(preview)) {
      throw Object.assign(new Error('This preview is out of date. Run `/goon hangars` again to see who it reaches now.'), { status: 409 });
    }
    this._preview = null;
    try {
      const result = { campaign: shown.campaign, reach: shown.reach, status: 'draft' };
      if (shown.reach > 0) {
        const sent = await this.campaigns.schedule(shown.campaign, { preview: shown.preview, by: by || BY, discord });
        result.status = sent.status;
        result.reach = sent.stats ? sent.stats.targeted : shown.reach;
      }
      await this._save({ lastRunAt: new Date(this.settings.now()).toISOString(), lastRunBy: by, lastRun: result, error: null });
      if (result.reach) this.emit('log', 'GOON.VC', `hangar refresh: ${result.reach} going out${by ? `, sent by ${by}` : ''}`);
      return result;
    } catch (error) {
      await this._save({ error: errorMessage(error) });
      this.emit('error', 'hangars', errorMessage(error));
      throw error;
    }
  }

  /**
   * Stop hangar refreshes still scheduled, sending, or paused.
   * @param {Object} [options]
   * @param {string} [options.by]
   * @returns {Promise<{ cancelled: number }>} DMs that won't go out
   */
  async halt ({ by = null } = {}) {
    if (this._sending) await this._sending.catch(() => {});
    let cancelled = 0;
    for (const campaign of this._open()) {
      cancelled += (campaign.stats && campaign.stats.pending) || 0;
      await this.campaigns.cancel(campaign.id, { by: by || BY });
    }
    this._preview = null;
    this.emit('log', 'GOON.VC', `hangar refresh stopped${by ? ` by ${by}` : ''}${cancelled ? `; ${cancelled} not sent` : ''}`);
    return { cancelled };
  }

  async _draft () {
    const campaigns = this.campaigns;
    const next = refresh.draft(this.contract);
    const open = campaigns.list().find((campaign) => campaign.title === next.title && campaign.status === 'draft');
    const saved = open
      ? await campaigns.update(open.id, { content: next.content, filter: next.filter }, { by: BY })
      : await campaigns.create(next, { owner: next.owner, by: BY });
    const counts = await campaigns.preview(saved.id);
    const skips = this._skips.get(saved.id) || { current: 0, asked: 0 };
    const notes = this._notes.get(saved.id) || [];
    const names = (counts.recipients || []).map((recipient) => recipient.name || 'Unnamed member');
    return {
      campaign: saved.id,
      preview: counts.id,
      recipients: refresh.lines(notes, names),
      reach: names.length,
      waiting: Math.max(0, (counts.reach || 0) - names.length),
      found: counts.found,
      optedOut: counts.optedOut || 0,
      current: skips.current,
      asked: skips.asked
    };
  }

  _assertAvailable () {
    if (!this.campaigns) throw Object.assign(new Error('Campaigns are not running here, so a hangar refresh can’t either.'), { status: 503 });
    if (!this.settings.hangar) throw Object.assign(new Error('Hangar sync is not running here, so a hangar refresh can’t either.'), { status: 503 });
    if (!this.available) throw Object.assign(new Error('There is no hangar refresh set up (contracts/hangar-refresh.json).'), { status: 503 });
  }

  async _save (patch) {
    this.state = Object.assign({}, this.state, patch);
    if (this.store) await this.store.set(STATE_KEY, this.state);
  }

  /**
   * Express middleware for `GET /services/hangars` ({@link HangarRefresh#status}).
   * @returns {Function}
   */
  middleware () {
    return (req, res, next) => {
      const url = new URL(req.originalUrl || req.url, 'http://localhost');
      const pathname = (req.path || url.pathname).replace(/\/+$/, '');
      if (pathname !== PATH) return next();
      if (String(req.method || 'GET').toUpperCase() !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      sendJson(res, 200, this.status());
    };
  }
}

module.exports = HangarRefresh;
module.exports.PATH = PATH;
