'use strict';

/**
 * @fileoverview `/ships`: a browser over the Star Citizen ship catalog bundled
 * with `@rsi/star-citizen` (`data/ships/catalog.json`, from the Star Citizen
 * Wiki vehicles API). The table is rendered into the built page; the client
 * only filters and sorts rows already there.
 */

const fs = require('fs');
const path = require('path');
const clientScript = require('../functions/clientScript');
const escapeHtml = require('../functions/escapeHtml');

/**
 * Read the bundled ship catalog (the package does not export the file, so
 * it is found next to the package entry point).
 * @private
 * @returns {Array<Object>}
 */
function loadShips () {
  try {
    const entry = require.resolve('@rsi/star-citizen');
    const root = path.resolve(path.dirname(entry), '..');
    const raw = JSON.parse(fs.readFileSync(path.join(root, 'data', 'ships', 'catalog.json'), 'utf8'));
    const ships = Array.isArray(raw.ships) ? raw.ships : [];
    return ships
      .filter((ship) => ship && ship.slug)
      .map((ship) => ({
        slug: String(ship.slug),
        name: String(ship.name || ship.slug).split('\n')[0].trim(),
        manufacturer: ship.manufacturer ? String(ship.manufacturer) : '',
        type: ship.type ? String(ship.type) : '',
        size: ship.size ? String(ship.size) : '',
        isSpaceship: ship.isSpaceship !== false
      }))
      .sort((a, b) => a.manufacturer.localeCompare(b.manufacturer) || a.name.localeCompare(b.name));
  } catch (_) {
    return [];
  }
}

/**
 * Distinct non-empty values of one field, sorted.
 * @private
 * @param {Array<Object>} ships
 * @param {string} key
 * @returns {Array<string>}
 */
function distinct (ships, key) {
  return Array.from(new Set(ships.map((ship) => ship[key]).filter(Boolean))).sort();
}

function renderStyles () {
  return `
      .ships-page { display: none; margin: 3em auto; max-width: 60em; padding: 0 1em 3em; text-align: left; }
      .ships-page h1, .ships-page .ships-lead { text-align: center; }
      .ships-page .ships-lead, .ships-page .ships-meta { color: #999; }
      .ships-filters { display: flex; flex-wrap: wrap; gap: 0.5em; justify-content: center; margin: 1em 0; }
      .ships-filters input, .ships-filters select { background: #111; border: 1px solid rgba(255, 255, 255, 0.4); border-radius: 4px; color: #fff; font: inherit; padding: 0.4em 0.6em; }
      .ships-filters input { flex: 1 1 14em; }
      .ships-table { border-collapse: collapse; width: 100%; }
      .ships-table th, .ships-table td { border-bottom: 1px solid rgba(255, 255, 255, 0.15); padding: 0.4em 0.5em; text-align: left; }
      .ships-table th button { background: none; border: 0; color: inherit; cursor: pointer; font: inherit; font-weight: bold; padding: 0; }
      .ships-table tbody tr:hover { background: rgba(255, 255, 255, 0.06); }
      .ships-table tr[hidden] { display: none; }
      @media (max-width: 40em) { .ships-table .ships-col-type { display: none; } }`;
}

/**
 * `/ships`.
 * @param {Object} props
 * @param {string} [props.path] Page path (default `/ships`).
 * @param {Array<Object>} [props.ships] Defaults to the bundled catalog.
 * @returns {string}
 */
function renderHtml (props = {}) {
  const ships = Array.isArray(props.ships) ? props.ships : loadShips();
  const option = (value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`;
  const rows = ships.map((ship) => `<tr data-name="${escapeHtml(ship.name.toLowerCase())}" data-manufacturer="${escapeHtml(ship.manufacturer)}" data-type="${escapeHtml(ship.type)}" data-size="${escapeHtml(ship.size)}" data-kind="${ship.isSpaceship ? 'ship' : 'vehicle'}">
            <td>${escapeHtml(ship.name)}</td>
            <td>${escapeHtml(ship.manufacturer)}</td>
            <td class="ships-col-type">${escapeHtml(ship.type)}</td>
            <td>${escapeHtml(ship.size)}</td>
          </tr>`).join('\n          ');
  return `<main id="ships-page" class="ships-page" data-path="${escapeHtml(props.path || '/ships')}">
      <h1>Ships</h1>
      <p class="ships-lead">Every ship and ground vehicle in Star Citizen, from the Star Citizen Wiki.</p>
      <form id="ships-filters" class="ships-filters" role="search">
        <input id="ships-search" type="search" placeholder="Search by name" aria-label="Search by name" autocomplete="off" spellcheck="false">
        <select id="ships-manufacturer" aria-label="Manufacturer"><option value="">All manufacturers</option>${distinct(ships, 'manufacturer').map(option).join('')}</select>
        <select id="ships-type" aria-label="Role"><option value="">All roles</option>${distinct(ships, 'type').map(option).join('')}</select>
        <select id="ships-size" aria-label="Size"><option value="">All sizes</option>${distinct(ships, 'size').map(option).join('')}</select>
        <select id="ships-kind" aria-label="Kind"><option value="ship">Spaceships</option><option value="vehicle">Ground vehicles</option><option value="">Both</option></select>
      </form>
      <p id="ships-count" class="ships-meta" role="status">${ships.length} ships and vehicles</p>
      <table class="ships-table">
        <thead>
          <tr>
            <th><button type="button" data-sort="name">Name</button></th>
            <th><button type="button" data-sort="manufacturer">Manufacturer</button></th>
            <th class="ships-col-type"><button type="button" data-sort="type">Role</button></th>
            <th><button type="button" data-sort="size">Size</button></th>
          </tr>
        </thead>
        <tbody id="ships-rows">
          ${rows}
        </tbody>
      </table>
    </main>`;
}

function renderScript () {
  return CLIENT.tag();
}

function client () {
  var page = document.getElementById('ships-page');
  var body = document.getElementById('ships-rows');
  if (!page || !body) return;
  var path = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  if (path.toLowerCase() !== String(page.getAttribute('data-path') || '/ships').toLowerCase()) return;

  var controls = {
    search: document.getElementById('ships-search'),
    manufacturer: document.getElementById('ships-manufacturer'),
    type: document.getElementById('ships-type'),
    size: document.getElementById('ships-size'),
    kind: document.getElementById('ships-kind')
  };
  var count = document.getElementById('ships-count');
  var SIZES = ['Vehicle', 'Snub', 'Small', 'Medium', 'Large', 'Capital'];
  var sortKey = 'manufacturer';
  var sortDir = 1;

  var params = new URLSearchParams(window.location.search);
  Object.keys(controls).forEach(function (key) {
    var value = params.get(key === 'search' ? 'q' : key);
    if (value != null && controls[key]) controls[key].value = value;
  });

  function rows () {
    return Array.prototype.slice.call(body.querySelectorAll('tr'));
  }

  function apply () {
    var q = (controls.search.value || '').trim().toLowerCase();
    var shown = 0;
    rows().forEach(function (row) {
      var visible = (!q || row.getAttribute('data-name').indexOf(q) !== -1)
        && (!controls.manufacturer.value || row.getAttribute('data-manufacturer') === controls.manufacturer.value)
        && (!controls.type.value || row.getAttribute('data-type') === controls.type.value)
        && (!controls.size.value || row.getAttribute('data-size') === controls.size.value)
        && (!controls.kind.value || row.getAttribute('data-kind') === controls.kind.value);
      row.hidden = !visible;
      if (visible) shown++;
    });
    if (count) count.textContent = shown + (shown === 1 ? ' match' : ' matches');
    var next = new URLSearchParams();
    if (q) next.set('q', controls.search.value.trim());
    ['manufacturer', 'type', 'size'].forEach(function (key) {
      if (controls[key].value) next.set(key, controls[key].value);
    });
    if (controls.kind.value !== 'ship') next.set('kind', controls.kind.value);
    var query = next.toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : ''));
  }

  function value (row, key) {
    if (key === 'size') {
      var index = SIZES.indexOf(row.getAttribute('data-size'));
      return index === -1 ? SIZES.length : index;
    }
    return String(row.getAttribute('data-' + key) || '').toLowerCase();
  }

  function sort () {
    var sorted = rows().sort(function (a, b) {
      var x = value(a, sortKey);
      var y = value(b, sortKey);
      if (x < y) return -sortDir;
      if (x > y) return sortDir;
      var n = value(a, 'name');
      var m = value(b, 'name');
      return n < m ? -1 : (n > m ? 1 : 0);
    });
    sorted.forEach(function (row) { body.appendChild(row); });
  }

  page.querySelectorAll('[data-sort]').forEach(function (button) {
    button.addEventListener('click', function () {
      var key = button.getAttribute('data-sort');
      sortDir = key === sortKey ? -sortDir : 1;
      sortKey = key;
      sort();
    });
  });
  var form = document.getElementById('ships-filters');
  if (form) form.addEventListener('submit', function (event) { event.preventDefault(); });
  Object.keys(controls).forEach(function (key) {
    if (!controls[key]) return;
    controls[key].addEventListener(key === 'search' ? 'input' : 'change', apply);
  });
  apply();
}

const CLIENT = clientScript('/scripts/ships.js', client, __filename);

module.exports = {
  id: 'ships-page',
  client: CLIENT,
  styles: renderStyles,
  render: renderHtml,
  script: renderScript,
  loadShips
};
