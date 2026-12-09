'use strict';

const clientScript = require('../functions/clientScript');
const escapeHtml = require('../functions/escapeHtml');
const elo = require('../functions/elo');

const API = '/services/leagues';

function renderLeaguesCss () {
  return `
      .league-page { display: none; margin: 0 auto; max-width: 46em; padding: 0 1em 3em; text-align: left; }
      .league-page > h1, .league-page > .operations-intro, .league-view > h1, .league-view > .league-tagline { text-align: center; }
      .league-meta { color: #bbb; font-size: 0.9em; letter-spacing: 0.04em; margin: 0.25em 0 0; text-align: center; }
      .league-seasons { display: flex; flex-wrap: wrap; gap: 0.4em; justify-content: center; margin: 1.25em 0 0; padding: 0; list-style: none; }
      .league-seasons a { border: 1px solid rgba(255, 255, 255, 0.3); border-radius: 999px; color: #ddd; display: inline-block; font-size: 0.85em; padding: 0.2em 0.8em; text-decoration: none; }
      .league-seasons a[aria-current="page"] { background: #fff; border-color: #fff; color: #111; font-weight: 700; }
      .league-standings td.num, .league-standings th.num { text-align: right; white-space: nowrap; }
      .league-standings .rating { color: #fff; font-weight: 700; }
      .league-duels li { align-items: baseline; display: flex; flex-wrap: wrap; gap: 0.25em 0.75em; margin: 0.35em 0; }
      .league-duels li.void .league-duel-text { color: #888; text-decoration: line-through; }
      .league-delta { color: #bbb; font-size: 0.9em; white-space: nowrap; }
      .league-duels button[data-duel] { background: none; border: 0; color: #aaa; cursor: pointer; font: inherit; font-size: 0.85em; padding: 0; text-decoration: underline; }
      .league-duels button[data-duel]:hover { color: #fff; }
      .league-duels li.league-edit-row { display: block; }
      .league-view { position: relative; }
      .league-view.has-lock > h1 { padding: 0 52px; }
      .league-lock { align-items: center; background: none; border: 1px solid rgba(255, 255, 255, 0.3); border-radius: 4px; color: #bbb; cursor: pointer; display: inline-flex; height: 44px; justify-content: center; padding: 0; position: absolute; right: 0; top: 0; width: 44px; }
      .league-lock:hover { border-color: #fff; color: #fff; }
      .league-lock.open { border-color: #ffb02e; color: #ffb02e; }
      .league-unlock { margin: 1em 0; }
      .league-page details > summary { cursor: pointer; font-weight: 600; }
      .league-page details[open] > summary { margin-bottom: 0.85em; }
      .league-page [hidden] { display: none !important; }`;
}

function renderFooter (props) {
  return `<footer>
        <div style="padding-top: 2em;"><a class="footer-login-button" href="${escapeHtml(props.loginPath)}">${props.loginLabel}</a></div>
        ${props.alliance || ''}
        <div><small>${props.copyright}</small></div>
      </footer>`;
}

function bestOfOptions (selected) {
  return [1, 3, 5, 7, 9].map((n) => `<option value="${n}"${n === selected ? ' selected' : ''}>Best of ${n}</option>`).join('');
}

/**
 * How ratings move, in plain words; the league page fills in its own numbers.
 * @returns {string}
 */
function renderRatingsHelp () {
  return `<section class="tournament-section league-help">
        <h2>How ratings work</h2>
        <p>Everyone starts at <span data-league-initial>${elo.DEFAULT_RATING}</span>. Each duel moves rating from the loser to the winner: a little for an expected win, a lot for an upset.</p>
        <p>Longer sets count for more. A duel is worth K × √(best of) at most, with K = <span data-league-k>${elo.DEFAULT_K}</span>, so a best of 3 moves ratings about 1.7× as much as a best of 1, and a best of 5 about 2.2×. The set score goes on record but doesn’t change the rating.</p>
        <p>In a <strong>perpetual</strong> league the ladder never resets. In a <strong>seasonal</strong> league everyone starts again each season, and a finished season’s standings stay on record.</p>
      </section>`;
}

/**
 * Leagues index: every league and the league creator; the page script fills
 * the list from the leagues service.
 * @param {Object} props
 * @param {string} props.heading Trusted HTML.
 * @param {string} props.intro Trusted HTML.
 * @param {string} props.basePath
 * @param {string} props.loginPath
 * @param {string} props.loginLabel Trusted HTML.
 * @param {string} props.copyright Trusted HTML.
 * @returns {string}
 */
function renderIndexHtml (props) {
  return `<main id="leagues-page" class="league-page" data-api="${API}" data-base="${escapeHtml(props.basePath)}" data-login="${escapeHtml(props.loginPath)}">
      <h1>${props.heading}</h1>
      <p class="operations-intro">${props.intro}</p>
      <section class="tournament-section">
        <h2>Leagues</h2>
        <div id="league-list"><p class="tournament-muted">Loading leagues…</p></div>
      </section>
      <section class="tournament-section">
        <h2>New league</h2>
        <p class="tournament-muted" id="league-signin" hidden><a href="${escapeHtml(props.loginPath)}">Sign in</a> to start a league or log duels.</p>
        <form class="tournament-form" id="league-create-form">
          <label>Name <input name="name" maxlength="48" required placeholder="Gladius Ladder"></label>
          <label>Tagline <input name="tagline" maxlength="120"></label>
          <label>Summary <textarea name="summary" maxlength="600"></textarea></label>
          <div class="tournament-row">
            <label>Kind <select name="kind">
              <option value="perpetual">Perpetual: one ladder, forever</option>
              <option value="seasonal">Seasonal: ratings restart each season</option>
            </select></label>
            <label>Usual set <select name="bestOf">${bestOfOptions(3)}</select></label>
          </div>
          <div class="tournament-row" data-seasonal hidden>
            <label>First season <input name="seasonName" maxlength="32" placeholder="Season 1"></label>
            <label>Planned end (optional) <input name="seasonEndsAt" type="date"></label>
          </div>
          <label>Pilots <span class="tournament-muted">optional, one per line; anyone who duels joins</span>
            <textarea name="players" spellcheck="false" autocomplete="off"></textarea></label>
          <details>
            <summary>Rating settings</summary>
            <div class="tournament-row">
              <label>K <input name="k" type="number" min="4" max="100" step="1" value="${elo.DEFAULT_K}"></label>
              <label>Starting rating <input name="initialRating" type="number" min="100" max="3000" step="1" value="${elo.DEFAULT_RATING}"></label>
            </div>
          </details>
          <button class="goon-button" type="submit">Create league</button>
          <p class="tournament-form-note" role="status"></p>
        </form>
      </section>
      ${renderRatingsHelp()}
      ${renderFooter(props)}
    </main>`;
}

/**
 * One page for every league under the index; the page script fills it from
 * the leagues service.
 * @param {Object} props Same as {@link renderIndexHtml}, plus `siteTitle`.
 * @returns {string}
 */
function renderLeagueHtml (props) {
  return `<main id="league-page" class="league-page" data-api="${API}" data-base="${escapeHtml(props.basePath)}" data-login="${escapeHtml(props.loginPath)}" data-site-title="${escapeHtml(props.siteTitle || '')}">
      <p class="page-back"><a href="${escapeHtml(props.basePath)}">&larr; Leagues</a></p>
      <div class="league-view" id="league-view"><p class="tournament-muted">Loading…</p></div>
      <div id="league-help" hidden>${renderRatingsHelp()}</div>
      <section class="tournament-log" id="league-log" hidden></section>
      ${renderFooter(props)}
    </main>`;
}

function renderLeaguesScript () {
  return CLIENT.tag();
}

/**
 * goon.vc league pages: the index (every league and the creator) and one page
 * per league (standings for a season, logging a duel, voiding a mistake,
 * editing a past result behind the padlock, starting the next season, and
 * the league's permanent log), all through the leagues service. The
 * password is kept in memory only and sent as `X-League-Password`.
 */
function client () {
  const indexEl = document.getElementById('leagues-page');
  const pageEl = document.getElementById('league-page');
  const host = indexEl || pageEl;
  if (!host) return;
  const base = (host.getAttribute('data-base') || '/leagues').replace(/\/+$/, '');
  const api = host.getAttribute('data-api') || '/services/leagues';
  const siteTitle = (pageEl && pageEl.getAttribute('data-site-title')) || 'GOON SQUAD';
  const login = host.getAttribute('data-login') || '/sessions';
  const path = (window.location.pathname || '/').replace(/\/+$/, '');
  let password = null;

  function esc (value) {
    return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function request (method, url, body) {
    const res = await fetch(url, {
      method,
      headers: Object.assign(
        { Accept: 'application/json' },
        body ? { 'Content-Type': 'application/json' } : {},
        password && method !== 'GET' ? { 'X-League-Password': password } : {}
      ),
      body: body ? JSON.stringify(body) : undefined
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      const error = new Error((data && data.error) || `Request failed (${res.status})`);
      error.status = res.status;
      throw error;
    }
    return data;
  }

  function when (iso, options) {
    const date = new Date(iso);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleString(undefined, Object.assign({ year: 'numeric', month: 'short', day: 'numeric' }, options || {}));
  }

  function note (form, message, isError) {
    const el = form.querySelector('.tournament-form-note');
    el.textContent = message;
    el.className = 'tournament-form-note' + (isError ? ' error' : '');
  }

  function busy (form, value) {
    form.querySelectorAll('button').forEach((button) => { button.disabled = value; });
  }

  function leaguePath (id) {
    return `${base}/${encodeURIComponent(id)}`;
  }

  function dateEnd (value) {
    return value ? new Date(`${value}T23:59:59`).toISOString() : null;
  }

  function bestOfOptions (selected) {
    return [1, 3, 5, 7, 9].map((n) => `<option value="${n}"${n === selected ? ' selected' : ''}>Best of ${n}</option>`).join('');
  }

  function plural (n, word) {
    return `${n} ${word}${n === 1 ? '' : 's'}`;
  }

  /* ---------- index ---------- */

  function listTable (leagues) {
    if (!leagues.length) return '<p class="tournament-muted">No leagues yet. Start one below.</p>';
    const rows = leagues.map((league) => `<tr>
        <td><a href="${esc(leaguePath(league.id))}">${esc(league.name)}</a>${league.tagline ? `<br><span class="tournament-muted">${esc(league.tagline)}</span>` : ''}</td>
        <td>${league.kind === 'seasonal' ? esc(league.season.name) : 'Perpetual'}</td>
        <td>${esc(league.players)}</td>
        <td>${league.leader ? `<span class="champion">${esc(league.leader.name)}</span> <span class="tournament-muted">${esc(league.leader.rating)}</span>` : '<span class="tournament-muted">No duels yet</span>'}</td>
      </tr>`).join('');
    return `<table class="tournament-results">
      <thead><tr><th>League</th><th>Season</th><th>Pilots</th><th>Leader</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  // Starting a league needs a signed-in member.
  function signedOut (viewer) {
    if (!viewer || viewer.signedIn) return;
    const form = document.getElementById('league-create-form');
    const signin = document.getElementById('league-signin');
    if (form) form.hidden = true;
    if (signin) signin.hidden = false;
  }

  async function showIndex () {
    const form = document.getElementById('league-create-form');
    if (form) {
      const seasonal = form.querySelector('[data-seasonal]');
      const sync = () => { seasonal.hidden = form.kind.value !== 'seasonal'; };
      form.kind.addEventListener('change', sync);
      sync();
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        busy(form, true);
        try {
          const league = await request('POST', api, {
            name: form.name.value,
            tagline: form.tagline.value,
            summary: form.summary.value,
            kind: form.kind.value,
            bestOf: Number(form.bestOf.value),
            k: form.k.value,
            initialRating: form.initialRating.value,
            players: form.players.value.split(/[,\n;]+/).map((name) => name.trim()).filter(Boolean),
            season: form.kind.value === 'seasonal' ? { name: form.seasonName.value, endsAt: dateEnd(form.seasonEndsAt.value) } : undefined
          });
          window.location.href = leaguePath(league.id);
        } catch (error) {
          note(form, error.message, true);
          busy(form, false);
          if (error.status === 401) signedOut({ signedIn: false });
        }
      });
    }
    const list = document.getElementById('league-list');
    try {
      const data = await request('GET', api);
      if (list) list.innerHTML = listTable(data.leagues);
      signedOut(data.viewer);
    } catch (error) {
      if (list) list.innerHTML = `<p class="tournament-muted">Leagues are unavailable right now (${esc(error.message)}).</p>`;
    }
  }

  /* ---------- league ---------- */

  function streak (n) {
    if (!n) return '';
    return n > 0 ? `W${n}` : `L${-n}`;
  }

  function standingsTable (season) {
    const waiting = season.waiting && season.waiting.length
      ? `<p class="tournament-muted">Yet to duel: ${season.waiting.map(esc).join(', ')}</p>`
      : '';
    if (!season.standings.length) {
      return `<p class="tournament-muted">${season.status === 'active' ? 'No duels this season yet. Log the first one below.' : 'No duels were logged this season.'}</p>${waiting}`;
    }
    const rows = season.standings.map((p) => `<tr>
        <td class="num">${esc(p.rank)}</td>
        <td${p.rank === 1 ? ' class="champion"' : ''}>${esc(p.name)}</td>
        <td class="num rating">${esc(p.rating)}</td>
        <td class="num">${esc(p.wins)}–${esc(p.losses)}</td>
        <td class="num">${esc(p.gamesWon)}–${esc(p.gamesLost)}</td>
        <td class="num">${esc(streak(p.streak))}</td>
        <td class="num">${esc(p.peak)}</td>
      </tr>`).join('');
    return `<table class="tournament-results league-standings">
      <thead><tr><th class="num">#</th><th>Pilot</th><th class="num">Rating</th><th class="num">Duels</th><th class="num">Games</th><th class="num">Streak</th><th class="num">Peak</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>${waiting}`;
  }

  function duelList (duels, open, editing) {
    if (!duels.length) return '<p class="tournament-muted">No duels yet.</p>';
    const items = duels.slice().reverse().map((duel) => {
      const change = duel.change;
      const delta = change && !duel.voided
        ? `<span class="league-delta">${esc(duel.winner)} ${esc(change.winner[1])} (+${esc(Math.round(change.points))}) · ${esc(duel.loser)} ${esc(change.loser[1])} (−${esc(Math.round(change.points))})</span>`
        : duel.voided ? `<span class="league-delta">Void${duel.voided.reason ? `: ${esc(duel.voided.reason)}` : ''}</span>` : '';
      const action = (open
        ? `<button type="button" data-duel="${esc(duel.id)}" data-action="${duel.voided ? 'restore' : 'void'}">${duel.voided ? 'Restore' : 'Void'}</button>`
        : '') + (editing && !duel.source
        ? ` <button type="button" data-duel="${esc(duel.id)}" data-action="edit">Edit</button>`
        : '');
      return `<li class="${duel.voided ? 'void' : ''}">
          <time class="tournament-muted" datetime="${esc(duel.playedAt || duel.loggedAt)}">${esc(when(duel.playedAt || duel.loggedAt, { year: undefined }))}</time>
          <span class="league-duel-text"><strong>${esc(duel.winner)}</strong> beat ${esc(duel.loser)} ${esc(duel.score.join('–'))} <span class="tournament-muted">(best of ${esc(duel.bestOf)})</span>${duel.source ? ` <span class="tournament-muted">— <a href="${esc(duel.source.path)}">${esc(duel.source.name)}</a></span>` : ''}${duel.note ? ` <span class="tournament-muted">— ${esc(duel.note)}</span>` : ''}${duel.confirmedBy ? ` <span class="tournament-muted">— confirmed by ${esc(duel.confirmedBy)} on Discord</span>` : ''}${duel.edited ? ` <span class="tournament-muted">— edited ${esc(when(duel.edited.at, { year: undefined }))}</span>` : ''}</span>
          ${delta}
          ${action}
        </li>`;
    }).join('');
    return `<ol class="league-duels" reversed>${items}</ol>`;
  }

  /** Datalist options: roster names containing the typed text, then Discord members as `@handle`. */
  function pilotOptions (roster, typed, handles) {
    const wanted = typed.replace(/^@/, '').toLowerCase();
    const names = typed.startsWith('@') ? [] : roster.filter((name) => name.toLowerCase().includes(wanted));
    return names.map((name) => `<option value="${esc(name)}"></option>`)
      .concat(handles.map((entry) => `<option value="@${esc(entry.handle)}">${esc(entry.name)}</option>`))
      .join('');
  }

  function scoreOptions (bestOf, selected) {
    const need = (bestOf + 1) / 2;
    const out = [];
    for (let lost = 0; lost < need; lost++) out.push(`<option value="${lost}"${lost === selected ? ' selected' : ''}>${need}–${lost}</option>`);
    return out.join('');
  }

  /** `iso` as a `datetime-local` value in the visitor's zone. */
  function localInput (iso) {
    const date = new Date(iso);
    if (isNaN(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function padlock (open) {
    return `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="1.5"/><path d="${open ? 'M8 11V7a4 4 0 0 1 7.6-1.7' : 'M8 11V7a4 4 0 0 1 8 0v4'}"/></svg>`;
  }

  function editForm (duel, roster) {
    const played = localInput(duel.playedAt || duel.loggedAt);
    return `<form class="tournament-form league-edit" data-duel="${esc(duel.id)}">
        <datalist id="league-edit-roster">${pilotOptions(roster, '', [])}</datalist>
        <div class="tournament-row">
          <label>Winner <input name="winner" list="league-edit-roster" maxlength="24" required autocomplete="off" value="${esc(duel.winner)}"></label>
          <label>Loser <input name="loser" list="league-edit-roster" maxlength="24" required autocomplete="off" value="${esc(duel.loser)}"></label>
        </div>
        <div class="tournament-row">
          <label>Set <select name="bestOf">${bestOfOptions(duel.bestOf)}</select></label>
          <label>Score <select name="lost">${scoreOptions(duel.bestOf, duel.score[1])}</select></label>
          <label>Played <input name="played" type="datetime-local" value="${esc(played)}" data-was="${esc(played)}"></label>
        </div>
        <label>Note (optional) <input name="note" maxlength="140" value="${esc(duel.note || '')}"></label>
        <button class="goon-button" type="submit">Save</button>
        <button class="goon-button" type="button" data-cancel>Cancel</button>
        <p class="tournament-form-note" role="status"></p>
      </form>`;
  }

  const FIELD_LABELS = { winner: 'winner', loser: 'loser', bestOf: 'set', score: 'score', playedAt: 'played', note: 'note' };

  function fieldValue (key, value) {
    if (key === 'score') return (value || []).join('–');
    if (key === 'bestOf') return `best of ${value}`;
    if (key === 'playedAt') return when(value, { hour: 'numeric', minute: '2-digit' });
    if (key === 'note') return value ? `“${value}”` : 'none';
    return value;
  }

  function logLine (entry) {
    const by = entry.by ? ` <span class="tournament-muted">— ${esc(entry.by)}</span>` : '';
    let what;
    switch (entry.type) {
      case 'create': what = `League created (${esc(entry.kind)})${entry.players && entry.players.length ? ` with ${plural(entry.players.length, 'pilot')}` : ''}.`; break;
      case 'join': what = `${esc(entry.name)} joined.`; break;
      case 'link': what = `${esc(entry.name)} was linked to their Discord account.`; break;
      case 'merge': what = `${esc(entry.name)} and ${esc(entry.other)} turned out to be the same member; ${esc(entry.other)} is no longer linked.`; break;
      case 'update': what = `Details edited: ${esc((entry.fields || []).join(', '))}.`; break;
      case 'duel': what = `<strong>${esc(entry.winner)}</strong> beat ${esc(entry.loser)} ${esc((entry.score || []).join('–'))} (best of ${esc(entry.bestOf)})${entry.confirmedBy ? `, confirmed by ${esc(entry.confirmedBy)} on Discord` : ''}.`; break;
      case 'void': what = `Duel ${esc(entry.duel)} (${esc(entry.winner)} over ${esc(entry.loser)}) voided${entry.reason ? `: ${esc(entry.reason)}` : ''}.`; break;
      case 'restore': what = `Duel ${esc(entry.duel)} (${esc(entry.winner)} over ${esc(entry.loser)}) restored.`; break;
      case 'edit': {
        const changes = (entry.fields || []).map((key) => `${esc(FIELD_LABELS[key] || key)} ${esc(fieldValue(key, (entry.before || {})[key]))} → ${esc(fieldValue(key, (entry.after || {})[key]))}`);
        what = `Duel ${esc(entry.duel)} (${esc(entry.winner)} over ${esc(entry.loser)}) edited: ${changes.join('; ')}.`;
        break;
      }
      case 'season-end': what = `${esc(entry.name || `Season ${entry.season}`)} closed${entry.champion ? `; <strong>${esc(entry.champion)}</strong> finished first` : ''}.`; break;
      case 'season-start': what = `${esc(entry.name)} began.`; break;
      case 'tournament': {
        const parts = [];
        if ((entry.duels || []).length) parts.push(`${plural(entry.duels.length, 'set')} logged as duels, dated when they were played`);
        if ((entry.voided || []).length) parts.push(`${plural(entry.voided.length, 'duel')} voided because its results changed`);
        if ((entry.restored || []).length) parts.push(`${plural(entry.restored.length, 'duel')} restored`);
        what = `<a href="${esc(entry.path)}">${esc(entry.name)}</a>: ${parts.join('; ')}.`;
        break;
      }
      default: what = esc(entry.type);
    }
    return `<li><time datetime="${esc(entry.at)}">${esc(when(entry.at, { year: undefined, hour: 'numeric', minute: '2-digit' }))}</time>${what}${by}</li>`;
  }

  function render (view, league, seasonNumber) {
    const latest = league.seasons[league.seasons.length - 1];
    const season = league.seasons.find((entry) => entry.number === seasonNumber) || latest;
    const open = season.status === 'active';
    // Signed in to add pilots; a linked Discord account to log duels; a
    // moderator (an operator or a PERMAFLEET officer) to void, edit, start
    // seasons, or edit the league (and to log duels without Discord).
    const viewer = league.viewer || null;
    const canWrite = !viewer || viewer.signedIn === true;
    const canModerate = !viewer || viewer.moderator === true;
    const canLog = canModerate || !viewer || viewer.discord === true;
    if (!canModerate) password = null;
    const editing = open && canModerate && !!password;
    const seasonal = league.kind === 'seasonal';
    document.title = `${league.name} — ${siteTitle}`;
    view.classList.toggle('has-lock', open && canModerate);
    const lock = open && canModerate
      ? `<button class="league-lock${editing ? ' open' : ''}" id="league-lock" type="button" aria-label="${editing ? 'Lock editing again' : 'Unlock to edit past results'}" title="${editing ? 'Unlocked: click to lock' : 'Locked: enter the password to edit past results'}">${padlock(editing)}</button>
        <form class="tournament-form league-unlock" id="league-unlock" hidden>
          <p class="tournament-muted">Logged duels are on record. Enter the password to edit them.</p>
          <label>Password <input type="password" name="password" autocomplete="current-password"></label>
          <button class="goon-button" type="submit">Unlock</button>
          <button class="goon-button" type="button" data-cancel>Cancel</button>
          <p class="tournament-form-note" role="status"></p>
        </form>`
      : '';
    const editingNote = editing
      ? '<p class="tournament-muted">Unlocked for editing: correct any duel this season with Edit. Sets from a tournament are edited in the tournament.</p>'
      : '';
    const seasonTabs = seasonal && league.seasons.length > 1
      ? `<ul class="league-seasons">${league.seasons.slice().reverse().map((entry) => `<li><a href="${esc(leaguePath(league.id))}${entry === latest ? '' : `?season=${entry.number}`}"${entry === season ? ' aria-current="page"' : ''}>${esc(entry.name)}</a></li>`).join('')}</ul>`
      : '';
    const seasonLine = seasonal
      ? `<p class="tournament-muted">${esc(season.name)}: started ${esc(when(season.startedAt))}${season.endedAt ? `, closed ${esc(when(season.endedAt))}` : season.endsAt ? `, planned to end ${esc(when(season.endsAt))}` : ''}.${!open && season.champion ? ` <strong>${esc(season.champion)}</strong> finished first.` : ''}</p>`
      : '';
    const players = pilotOptions(league.players, '', []);
    const duelForm = open && !canWrite
      ? `<section class="tournament-section">
          <h2>Log a duel</h2>
          <p class="tournament-muted" id="league-duel-signin"><a href="${esc(login)}">Sign in with Discord</a> to log duels or add pilots. You can also log a duel with <code>/1v1</code> on Discord.</p>
        </section>`
      : open && !canLog
      ? `<section class="tournament-section">
          <h2>Log a duel</h2>
          <p class="tournament-muted" id="league-duel-link"><a href="${esc(login)}">Link your Discord account</a> to log duels here, or use <code>/1v1</code> on Discord.</p>
        </section>`
      : open
      ? `<section class="tournament-section">
          <h2>Log a duel</h2>
          <form class="tournament-form" id="league-duel-form">
            <datalist id="league-winner-options">${players}</datalist>
            <datalist id="league-loser-options">${players}</datalist>
            <div class="tournament-row">
              <label>Winner <input name="winner" list="league-winner-options" maxlength="33" placeholder="@handle or name" required autocomplete="off"></label>
              <label>Loser <input name="loser" list="league-loser-options" maxlength="33" placeholder="@handle or name" required autocomplete="off"></label>
            </div>
            <p class="tournament-muted">Type any name, or a Discord handle to find a member of our server. A pilot picked by <code>@handle</code> keeps their place in the league by their Discord account, whatever name they go by.</p>
            <div class="tournament-row">
              <label>Set <select name="bestOf">${bestOfOptions(league.bestOf)}</select></label>
              <label>Score <select name="lost">${scoreOptions(league.bestOf)}</select></label>
            </div>
            <label>Note (optional) <input name="note" maxlength="140" placeholder="Arrows, Area18"></label>
            <button class="goon-button" type="submit">Log duel</button>
            <p class="tournament-form-note" role="status"></p>
          </form>
        </section>`
      : '';
    const seasonForm = seasonal && open && canModerate
      ? `<details>
            <summary>Start the next season</summary>
            <form class="tournament-form" id="league-season-form">
              <p class="tournament-muted">Closes ${esc(season.name)}, keeps its standings on record, and starts everyone again at ${esc(league.initialRating)}.</p>
              <div class="tournament-row">
                <label>Name <input name="name" maxlength="32" placeholder="Season ${esc(latest.number + 1)}"></label>
                <label>Planned end (optional) <input name="endsAt" type="date"></label>
              </div>
              <button class="goon-button" type="submit">Close ${esc(season.name)} and start the next</button>
              <p class="tournament-form-note" role="status"></p>
            </form>
          </details>`
      : '';
    view.innerHTML = `${lock}<h1>${esc(league.name)}</h1>
      ${league.tagline ? `<p class="league-tagline">${esc(league.tagline)}</p>` : ''}
      <p class="league-meta">${seasonal ? 'Seasonal' : 'Perpetual'} league · usually best of ${esc(league.bestOf)} · ${esc(plural(league.players.length, 'pilot'))}</p>
      ${seasonTabs}
      ${league.summary ? `<p>${esc(league.summary)}</p>` : ''}
      <section class="tournament-section">
        <h2>${seasonal ? `Standings · ${esc(season.name)}` : 'Standings'}</h2>
        ${seasonLine}
        ${standingsTable(season)}
      </section>
      ${duelForm}
      <section class="tournament-section">
        <h2>Duels</h2>
        ${editingNote}
        ${duelList(league.duels.filter((duel) => duel.season === season.number), open && canModerate, editing)}
      </section>
      <section class="tournament-section"${canWrite ? '' : ' hidden'}>
        <h2>Manage</h2>
        <div class="tournament-form">
          ${seasonForm}
          <details>
            <summary>Add a pilot</summary>
            <form class="tournament-form" id="league-player-form">
              <label>Name <input name="name" maxlength="24" required autocomplete="off"></label>
              <button class="goon-button" type="submit">Add pilot</button>
              <p class="tournament-form-note" role="status"></p>
            </form>
          </details>
          <details${canModerate ? '' : ' hidden'}>
            <summary>Edit details</summary>
            <form class="tournament-form" id="league-edit-form">
              <label>Name <input name="name" maxlength="48" required value="${esc(league.name)}"></label>
              <label>Tagline <input name="tagline" maxlength="120" value="${esc(league.tagline)}"></label>
              <label>Summary <textarea name="summary" maxlength="600">${esc(league.summary)}</textarea></label>
              <label>Usual set <select name="bestOf">${bestOfOptions(league.bestOf)}</select></label>
              <button class="goon-button" type="submit">Save</button>
              <p class="tournament-form-note" role="status"></p>
            </form>
          </details>
        </div>
      </section>`;
  }

  async function showLeague (view, id) {
    const src = `${api}/${encodeURIComponent(id)}`;
    const log = document.getElementById('league-log');
    const help = document.getElementById('league-help');
    let wanted = Number(new URLSearchParams(window.location.search).get('season')) || null;

    const draw = (league) => {
      render(view, league, wanted);
      help.hidden = false;
      help.querySelectorAll('[data-league-initial]').forEach((el) => { el.textContent = league.initialRating; });
      help.querySelectorAll('[data-league-k]').forEach((el) => { el.textContent = league.k; });
      log.hidden = false;
      log.innerHTML = `<h2>On record</h2><ol>${league.log.slice().reverse().map(logLine).join('')}</ol>`;
      bind(league);
    };

    const submit = (form, run) => {
      if (!form) return;
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        busy(form, true);
        try {
          const league = await run(form);
          if (league) draw(league);
          else busy(form, false);
        } catch (error) {
          note(form, error.message, true);
          busy(form, false);
          // Signed out, or not a moderator after all: redraw with what the
          // service says this visitor may do.
          if ((error.status === 401 && !password) || error.status === 403) request('GET', src).then(draw, () => {});
        }
      });
    };

    const bind = (league) => {
      const duelForm = document.getElementById('league-duel-form');
      if (duelForm) {
        duelForm.bestOf.addEventListener('change', () => {
          duelForm.lost.innerHTML = scoreOptions(Number(duelForm.bestOf.value));
        });
        [duelForm.winner, duelForm.loser].forEach((input) => {
          const list = document.getElementById(input.getAttribute('list'));
          let timer = null;
          let asked = 0;
          input.addEventListener('input', () => {
            clearTimeout(timer);
            const typed = input.value.trim();
            list.innerHTML = pilotOptions(league.players, typed, []);
            if (typed.replace(/^@/, '').length < 2) return;
            timer = setTimeout(async () => {
              const ticket = ++asked;
              let handles = [];
              try {
                handles = (await request('GET', `${src}/handles?query=${encodeURIComponent(typed)}`)).handles;
              } catch (error) {
                return;
              }
              if (ticket === asked && input.value.trim() === typed) list.innerHTML = pilotOptions(league.players, typed, handles);
            }, 250);
          });
        });
      }
      submit(duelForm, (form) => {
        const bestOf = Number(form.bestOf.value);
        return request('POST', `${src}/duels`, {
          winner: form.winner.value,
          loser: form.loser.value,
          bestOf,
          score: [(bestOf + 1) / 2, Number(form.lost.value)],
          note: form.note.value
        });
      });
      submit(document.getElementById('league-season-form'), (form) => {
        if (!window.confirm('Close this season? Its standings are frozen and everyone starts again.')) return null;
        return request('POST', `${src}/seasons`, { name: form.name.value, endsAt: dateEnd(form.endsAt.value) }).then((data) => {
          wanted = null;
          window.history.replaceState(null, '', leaguePath(league.id));
          return data;
        });
      });
      submit(document.getElementById('league-player-form'), (form) => request('POST', `${src}/players`, { name: form.name.value }));
      submit(document.getElementById('league-edit-form'), (form) => request('PATCH', src, {
        name: form.name.value,
        tagline: form.tagline.value,
        summary: form.summary.value,
        bestOf: Number(form.bestOf.value)
      }));
      const lockButton = document.getElementById('league-lock');
      const unlockForm = document.getElementById('league-unlock');
      if (lockButton) {
        lockButton.addEventListener('click', () => {
          if (password) {
            password = null;
            draw(league);
            return;
          }
          unlockForm.hidden = !unlockForm.hidden;
          if (!unlockForm.hidden) unlockForm.password.focus();
        });
        unlockForm.querySelector('[data-cancel]').addEventListener('click', () => {
          unlockForm.hidden = true;
          unlockForm.password.value = '';
          lockButton.focus();
        });
        unlockForm.addEventListener('submit', async (event) => {
          event.preventDefault();
          const typed = unlockForm.password.value;
          if (!typed) return note(unlockForm, 'Enter the password.', true);
          busy(unlockForm, true);
          try {
            const fresh = await request('POST', `${src}/unlock`, { password: typed });
            password = typed;
            draw(fresh);
          } catch (error) {
            note(unlockForm, error.message, true);
            busy(unlockForm, false);
          }
        });
      }
      view.querySelectorAll('.league-duels button[data-duel]').forEach((button) => {
        button.addEventListener('click', async () => {
          const action = button.getAttribute('data-action');
          if (action === 'edit') {
            const item = button.closest('li');
            const next = item.nextElementSibling;
            if (next && next.classList.contains('league-edit-row')) return next.remove();
            const duel = league.duels.find((entry) => entry.id === button.getAttribute('data-duel'));
            if (!duel) return;
            const row = document.createElement('li');
            row.className = 'league-edit-row';
            row.innerHTML = editForm(duel, league.players);
            item.after(row);
            bindEdit(row.querySelector('form'), duel, league);
            return;
          }
          let body = {};
          if (action === 'void') {
            const reason = window.prompt('Void this duel? It stays on record but stops counting. Reason (optional):', '');
            if (reason === null) return;
            body = { reason };
          }
          button.disabled = true;
          try {
            draw(await request('POST', `${src}/duels/${encodeURIComponent(button.getAttribute('data-duel'))}/${action}`, body));
          } catch (error) {
            if (error.status === 401 && password) return relock(league, error.message);
            button.disabled = false;
            window.alert(error.message);
            if (error.status === 401 || error.status === 403) request('GET', src).then(draw, () => {});
          }
        });
      });
    };

    const relock = (league, message) => {
      password = null;
      draw(league);
      const form = document.getElementById('league-unlock');
      if (!form) return;
      form.hidden = false;
      note(form, message, true);
      form.password.focus();
    };

    const bindEdit = (form, duel, league) => {
      form.bestOf.addEventListener('change', () => {
        form.lost.innerHTML = scoreOptions(Number(form.bestOf.value));
      });
      form.querySelector('[data-cancel]').addEventListener('click', () => form.parentNode.remove());
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const bestOf = Number(form.bestOf.value);
        const body = {
          winner: form.winner.value,
          loser: form.loser.value,
          bestOf,
          score: [(bestOf + 1) / 2, Number(form.lost.value)],
          note: form.note.value
        };
        if (form.played.value && form.played.value !== form.played.getAttribute('data-was')) body.playedAt = new Date(form.played.value).toISOString();
        busy(form, true);
        try {
          draw(await request('PATCH', `${src}/duels/${encodeURIComponent(duel.id)}`, body));
        } catch (error) {
          if (error.status === 401 && password) return relock(league, error.message);
          note(form, error.message, true);
          busy(form, false);
        }
      });
    };

    draw(await request('GET', src));
  }

  if (indexEl && path.toLowerCase() === base.toLowerCase()) {
    showIndex();
    return;
  }
  if (!pageEl || path.toLowerCase().indexOf(base.toLowerCase() + '/') !== 0) return;
  const view = document.getElementById('league-view');
  const parts = path.slice(base.length + 1).split('/');
  let id = null;
  try { id = parts.length === 1 ? decodeURIComponent(parts[0]).toLowerCase() : null; } catch (e) { id = null; }
  const shown = id ? showLeague(view, id) : Promise.reject(Object.assign(new Error('Not found'), { status: 404 }));
  shown.catch((error) => {
    view.innerHTML = error.status === 404
      ? '<h1>Not found</h1><p class="tournament-muted">There is no league here. Check the leagues index.</p>'
      : `<p class="tournament-muted">Couldn’t load this league: ${esc(error.message)}</p>`;
  });
}

const CLIENT = clientScript('/scripts/leagues.js', client, __filename);

module.exports = {
  id: 'leagues-page',
  client: CLIENT,
  API,
  styles: renderLeaguesCss,
  render: renderIndexHtml,
  renderLeague: renderLeagueHtml,
  script: renderLeaguesScript
};
