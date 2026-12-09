'use strict';

// PERMAFLEET org chart, built by Kersa for PERMAFLEET officers. The roster
// (unit id → names) lives in this browser's localStorage only.
(function () {
  const root = document.getElementById('tool-permafleet-org-chart');
  if (!root) return;

  // id, title, subtitle, accent colour, children
  const STRUCTURE = {
    id: 'greenback', title: 'Greenback', sub: 'Applicant', accent: '#7a8ea3', children: [
      { id: 'permafleet', title: 'Permafleet', sub: 'Applies to join RSI organization', accent: '#35c8e8', children: [
        { id: 'p1', title: 'Prospect I', sub: 'First rank in PERMAFLEET program', accent: '#35c8e8', children: [
          { id: 'p2', title: 'Prospect II', sub: 'Promoted by leadership', accent: '#35c8e8', children: [
            { id: 'p3', title: 'Prospect III', sub: 'Promoted by leadership', accent: '#35c8e8', children: [
              { id: 'p4', title: 'Prospect IV', sub: 'Promoted by leadership', accent: '#35c8e8', children: [
                { id: 'p5', title: 'Prospect V', sub: 'Promoted by leadership', accent: '#35c8e8', children: [
                  { id: 'p6', title: 'Prospect VI', sub: 'Promoted by leadership', accent: '#35c8e8', children: [] }
                ] },
                { id: 'turtle', title: 'Turtle Brigade', sub: 'Basic infantry training', accent: '#5ad08a', children: [
                  { id: 'shellback', title: 'Shellback', sub: 'Elite infantry unit', accent: '#5ad08a', children: [] }
                ] },
                { id: 'bravo', title: 'Bravo Squadron', sub: 'Fighter squadron', accent: '#f2a541', children: [
                  { id: 'alpha', title: 'Alpha Squadron', sub: 'Top 5% of BRAVO', accent: '#f2a541', children: [] }
                ] },
                { id: 'rat', title: 'Rat Squadron', sub: 'Piracy unit', accent: '#e05252', children: [] },
                { id: 'officer', title: 'Permafleet Officer', sub: 'Officer training', accent: '#c88df0', children: [
                  { id: 'lieutenant', title: 'Lieutenant', sub: 'Selected by a Captain', accent: '#c88df0', children: [
                    { id: 'captain', title: 'Captain', sub: 'Selected by a Major', accent: '#c88df0', children: [
                      { id: 'major', title: 'Major', sub: 'Promoted by leadership', accent: '#c88df0', children: [] }
                    ] }
                  ] }
                ] },
                { id: 'enlisted1', title: 'Enlisted 1', sub: 'Selected into an official team', accent: '#6fa8dc', children: [
                  { id: 'enlisted2', title: 'Enlisted 2', sub: 'Performance & skill reward', accent: '#6fa8dc', children: [
                    { id: 'enlisted3', title: 'Enlisted 3', sub: 'Performance & skill reward', accent: '#6fa8dc', children: [] }
                  ] }
                ] }
              ] }
            ] }
          ] }
        ] }
      ] }
    ]
  };

  const KEY = 'permafleet-roster';
  const MAX_NAME = 64;
  const tree = root.querySelector('#pfo-tree');
  const status = root.querySelector('#pfo-status');
  const fileInput = root.querySelector('#pfo-file');

  // Keep only unit ids → arrays of non-empty strings, whatever was stored or imported.
  function clean (value) {
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    for (const [id, names] of Object.entries(value)) {
      if (!Array.isArray(names)) continue;
      const list = names.filter((n) => typeof n === 'string').map((n) => n.trim().slice(0, MAX_NAME)).filter(Boolean);
      if (list.length) out[id] = list;
    }
    return out;
  }

  let roster = {};
  try { roster = clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { roster = {}; }

  function save () {
    try { localStorage.setItem(KEY, JSON.stringify(roster)); } catch (e) {}
    status.textContent = '● Saved ' + new Date().toLocaleTimeString();
  }

  function el (tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function renderNode (n) {
    const li = el('li', 'node-wrap');
    const box = el('div', 'node');
    box.style.setProperty('--accent', n.accent);
    const head = el('div', 'node-head');
    head.appendChild(el('div', 'node-title', n.title));
    head.appendChild(el('div', 'node-sub', n.sub));
    box.appendChild(head);
    const members = el('div', 'members');
    const names = roster[n.id] || [];
    if (!names.length) members.appendChild(el('div', 'empty-hint', 'no members assigned'));
    names.forEach((name, i) => {
      const row = el('div', 'member');
      row.appendChild(el('span', 'dot'));
      const label = el('span', 'name', name);
      label.contentEditable = 'true';
      label.spellcheck = false;
      label.dataset.unit = n.id;
      label.dataset.index = String(i);
      row.appendChild(label);
      const rm = el('button', 'rm', '×');
      rm.type = 'button';
      rm.title = 'Remove ' + name;
      rm.setAttribute('aria-label', 'Remove ' + name);
      rm.dataset.pfo = 'remove';
      rm.dataset.unit = n.id;
      rm.dataset.index = String(i);
      row.appendChild(rm);
      members.appendChild(row);
    });
    const add = el('button', 'add-btn', '+ Add member');
    add.type = 'button';
    add.dataset.pfo = 'add';
    add.dataset.unit = n.id;
    members.appendChild(add);
    box.appendChild(members);
    li.appendChild(box);
    if (n.children.length) {
      const ul = el('ul', 'branch');
      n.children.forEach((c) => ul.appendChild(renderNode(c)));
      li.appendChild(ul);
    }
    return li;
  }

  function render () {
    const ul = el('ul', 'branch root');
    ul.appendChild(renderNode(STRUCTURE));
    tree.replaceChildren(ul);
  }

  root.addEventListener('click', (event) => {
    const target = event.target.closest('[data-pfo]');
    if (!target || !root.contains(target)) return;
    const unit = target.dataset.unit;
    const index = Number(target.dataset.index);
    switch (target.dataset.pfo) {
      case 'add': {
        const name = (window.prompt('Member name or handle:') || '').trim().slice(0, MAX_NAME);
        if (!name) return;
        (roster[unit] = roster[unit] || []).push(name);
        break;
      }
      case 'remove':
        if (!roster[unit]) return;
        roster[unit].splice(index, 1);
        if (!roster[unit].length) delete roster[unit];
        break;
      case 'clear':
        if (!window.confirm('Clear every name from every unit?')) return;
        roster = {};
        break;
      case 'export': {
        const blob = new Blob([JSON.stringify(roster, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'permafleet-roster.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        return;
      }
      case 'import':
        fileInput.click();
        return;
      default:
        return;
    }
    save();
    render();
  });

  // A name is edited in place; Enter or leaving it commits, and an empty name removes it.
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target.matches('.member .name')) {
      event.preventDefault();
      event.target.blur();
    }
  });
  root.addEventListener('focusout', (event) => {
    const label = event.target;
    if (!label.matches || !label.matches('.member .name')) return;
    const list = roster[label.dataset.unit];
    const index = Number(label.dataset.index);
    if (!list || index >= list.length) return;
    const value = label.textContent.trim().slice(0, MAX_NAME);
    if (value === list[index]) return;
    if (value) list[index] = value;
    else list.splice(index, 1);
    if (!list.length) delete roster[label.dataset.unit];
    save();
    render();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try { parsed = JSON.parse(reader.result); } catch (e) { window.alert('That file is not a roster.'); return; }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { window.alert('That file is not a roster.'); return; }
      roster = clean(parsed);
      save();
      render();
    };
    reader.readAsText(file);
  });

  render();
  // The tree is wider than the page: open it centred on the chain of command.
  const chart = root.querySelector('.chart');
  requestAnimationFrame(() => { chart.scrollLeft = (chart.scrollWidth - chart.clientWidth) / 2; });
})();
