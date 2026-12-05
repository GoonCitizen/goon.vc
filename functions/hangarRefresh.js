'use strict';

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '../contracts/hangar-refresh.json');
// Deliveries that count as asked: everything but a cancelled one.
const REACHED = ['pending', 'sent', 'closed', 'failed'];

/**
 * The hangar-refresh contract (`contracts/hangar-refresh.json`), or an empty
 * one when the file is missing or unreadable.
 * @param {string} [file]
 * @returns {Object} `{ guildId, title, since, script, message }`
 */
function load (file = FILE) {
  try {
    return Object.assign({ since: null }, JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (_) {
    return { guildId: null, title: null, since: null, script: null, message: null };
  }
}

/**
 * Milliseconds for an ISO time, or null when it is missing or not a date.
 * @param {*} value
 * @returns {number|null}
 */
function stamp (value) {
  if (value == null || value === '') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * When an import counts as already updated, or null when `since` is unset
 * (nobody is current; every member is asked once this round).
 * @param {Object} contract
 * @returns {number|null} ms
 */
function cutoff (contract) {
  if (!contract || contract.since == null || contract.since === '') return null;
  return stamp(contract.since);
}

/**
 * The staff campaign draft: the hangar walkthrough, offered to members of
 * the home server. Who still needs to export is narrowed on the audience.
 * @param {Object} contract
 * @returns {Object}
 */
function draft (contract) {
  return {
    title: contract.title,
    owner: { kind: 'staff' },
    content: { type: 'script', script: contract.script, text: contract.message },
    filter: {
      platforms: ['discord'],
      guilds: contract.guildId ? [String(contract.guildId)] : []
    }
  };
}

/**
 * An import on or after `since`. Unset `since`, or no import, is not current.
 * @param {Object} contract
 * @param {string|null} importedAt
 * @returns {boolean}
 */
function current (contract, importedAt) {
  const since = cutoff(contract);
  if (since == null) return false;
  const at = stamp(importedAt);
  return at != null && at >= since;
}

/**
 * Never imported first, then the oldest import. Ties keep target order.
 * @param {Array<{ target?: string, importedAt?: string|null }>} people
 * @returns {Array<Object>}
 */
function order (people) {
  return (people || []).slice().sort((a, b) => {
    const left = stamp(a.importedAt);
    const right = stamp(b.importedAt);
    if (left === null && right === null) return String(a.target || '').localeCompare(String(b.target || ''));
    if (left === null) return -1;
    if (right === null) return 1;
    return left - right || String(a.target || '').localeCompare(String(b.target || ''));
  });
}

/**
 * Who a round still needs to ask: not already asked, and not current.
 * `limit` keeps the stalest slice; the rest are `waiting`.
 * @param {Object} contract
 * @param {Array<{ target: string, importedAt?: string|null }>} people
 * @param {Set<string>|Array<string>} [asked]
 * @param {number} [limit]
 * @returns {{ due: Array<Object>, waiting: number, current: number, asked: number }}
 */
function select (contract, people, asked, limit) {
  const askedSet = asked instanceof Set ? asked : new Set(asked || []);
  const skips = { current: 0, asked: 0 };
  const due = [];
  for (const person of people || []) {
    if (askedSet.has(person.target)) skips.asked += 1;
    else if (current(contract, person.importedAt)) skips.current += 1;
    else due.push(person);
  }
  const ordered = order(due);
  const cap = Number.isFinite(limit) ? Math.max(0, limit) : ordered.length;
  return {
    due: ordered.slice(0, cap),
    waiting: Math.max(0, ordered.length - cap),
    current: skips.current,
    asked: skips.asked
  };
}

/**
 * One staging line: the display name and whether a hangar is on file.
 * @param {string} name
 * @param {string|null} [importedAt]
 * @returns {string}
 */
function label (name, importedAt) {
  const who = name || 'Unnamed member';
  const at = stamp(importedAt);
  if (at == null) return `${who} — never`;
  return `${who} — synced ${new Date(at).toISOString().slice(0, 10)}`;
}

/**
 * Staging lines for the names a preview will actually send, in that order.
 * Notes are the due list (name + import time); names a preview dropped
 * (opted out, past the cap) stay unused.
 * @param {Array<{ name?: string, importedAt?: string|null }>} notes
 * @param {Array<string>} names
 * @returns {Array<string>}
 */
function lines (notes, names) {
  const queues = new Map();
  for (const note of notes || []) {
    const key = note.name || 'Unnamed member';
    const list = queues.get(key) || [];
    list.push(note.importedAt || null);
    queues.set(key, list);
  }
  return (names || []).map((name) => {
    const list = queues.get(name);
    const importedAt = list && list.length ? list.shift() : null;
    return label(name, importedAt);
  });
}

/**
 * Discord user targets an earlier hangar-refresh campaign already reached
 * (or is reaching), from Doorman's deliveries; a cancelled delivery doesn't count.
 * @param {Object} contract
 * @param {Array<Object>} campaigns `[{ id, title }]`
 * @param {Object<string, Object<string, { status: string }>>} deliveries by campaign id, then target
 * @returns {Set<string>}
 */
function reached (contract, campaigns, deliveries) {
  const targets = new Set();
  for (const campaign of campaigns || []) {
    if (!contract || campaign.title !== contract.title) continue;
    for (const [target, delivery] of Object.entries((deliveries || {})[campaign.id] || {})) {
      if (REACHED.includes(delivery.status)) targets.add(target);
    }
  }
  return targets;
}

module.exports = { FILE, load, stamp, cutoff, draft, current, order, select, label, lines, reached };
