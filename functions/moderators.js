'use strict';

/**
 * Who may moderate community records (tournaments, leagues): an operator
 * (`contracts/goon-squad.json` `admins`), or a PERMAFLEET officer on record
 * (`contracts/alliance.json` `officers`, matched by any account linked to
 * the member). An officer still waiting for review, or turned away, is not
 * a moderator, and neither is a one-time RSI claim-link session.
 */

const { memberIsAdmin } = require('./siteAdmin');

/**
 * @param {Object|null} roster `{ organizations: [{ symbol, officers: string[] }] }`
 * @param {Object|null} member
 * @returns {string[]} org symbols listing one of the member's accounts as an officer
 */
function officerOrgs (roster, member) {
  const keys = new Set(((member && member.accounts) || []).map((account) => account && account.key).filter(Boolean));
  if (!keys.size || !roster || !Array.isArray(roster.organizations)) return [];
  return roster.organizations
    .filter((org) => Array.isArray(org.officers) && org.officers.some((account) => keys.has(account)))
    .map((org) => org.symbol);
}

/** Whether the member holds a linked Discord account. */
function hasDiscord (member) {
  return ((member && member.accounts) || []).some((account) => account && typeof account.key === 'string' && account.key.startsWith('discord:'));
}

/**
 * @param {Object|null} current `{ member, via }` from `Members#currentMember`
 * @param {Object} [options]
 * @param {*} [options.admins] operators, as `memberIsAdmin` takes them
 * @param {Object} [options.roster] the alliance roster
 * @returns {boolean}
 */
function isModerator (current, options = {}) {
  const member = current && current.member;
  if (!member || current.via === 'rsi-link') return false;
  if (memberIsAdmin(member, options.admins)) return true;
  const review = member.review && member.review.status;
  if (review === 'pending' || review === 'denied') return false;
  return officerOrgs(options.roster, member).length > 0;
}

/**
 * The `viewer(req)` hook Tournaments and Leagues take.
 * @param {Object} options
 * @param {Object} options.members `Members` (for `currentMember`)
 * @param {*} [options.admins]
 * @param {Function} [options.roster] `() => roster`, read on every call
 * @returns {Function} `async (req) => { signedIn, name, moderator, discord }`
 */
function createViewer ({ members, admins, roster }) {
  return async (req) => {
    const current = members ? await members.currentMember(req).catch(() => null) : null;
    if (!current || !current.member) return { signedIn: false, name: null, moderator: false, discord: false };
    return {
      signedIn: true,
      name: current.member.displayName || 'A member',
      moderator: isModerator(current, { admins, roster: typeof roster === 'function' ? roster() : roster }),
      discord: hasDiscord(current.member)
    };
  };
}

module.exports = { officerOrgs, hasDiscord, isModerator, createViewer };
