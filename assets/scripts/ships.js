// Compiled from components/ShipsPage.js by `npm run build`. Edit the component, not this file.
'use strict';

(function client () {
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
})(window);
