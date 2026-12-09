'use strict';

const escapeHtml = require('../functions/escapeHtml');

const ID = /^[a-z0-9-]+$/;

function renderCss () {
  return `
      .qual-page { display: none; margin: 0 auto; max-width: 40em; padding: 0 1em 3em; text-align: left; }
      .qual-page > h1, .qual-page > .operations-intro { text-align: center; }
      .qual-progress { position: sticky; top: 0; height: 4px; background: rgba(255,255,255,0.1); z-index: 2; margin: 0 -1em 1.5em; }
      .qual-progress > span { display: block; height: 100%; width: 0; background: currentColor; transition: width 0.2s; }
      .qual-lesson { margin: 0 0 3em; opacity: 0.25; transform: translateY(1em); transition: opacity 0.5s, transform 0.5s; }
      .qual-lesson.seen { opacity: 1; transform: none; }
      .qual-lesson .qual-track { font-size: 0.75em; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.7; }
      .qual-lesson .qual-source { font-size: 0.8em; opacity: 0.6; font-style: italic; }
      .qual-options { display: grid; gap: 1em; grid-template-columns: repeat(auto-fit, minmax(10em, 1fr)); margin: 2em 0; }
      .qual-options .operation-card { text-align: center; }
      .qual-question { margin: 0 0 1.5em; }
      .qual-question label { display: block; padding: 0.35em 0.5em; cursor: pointer; border-radius: 4px; }
      .qual-question label:hover { background: rgba(255,255,255,0.06); }
      .qual-question.right label.answer { background: rgba(60,200,90,0.25); }
      .qual-question.wrong label.picked { background: rgba(220,60,60,0.3); }
      .qual-question.wrong label.answer { background: rgba(60,200,90,0.25); }
      .qual-why { display: none; font-size: 0.85em; opacity: 0.8; margin: 0.3em 0.5em; }
      .qual-graded .qual-why { display: block; }
      .qual-result { font-size: 1.2em; text-align: center; margin: 1em 0; }`;
}

function load (data) {
  const source = data || require('../contracts/qualifications.json');
  const tests = (source.tests || []).filter((test) => test && ID.test(String(test.id || '')) && Array.isArray(test.questions))
    .map((test) => Object.assign({}, test, {
      questions: test.questions.filter((q) => q && q.q && Array.isArray(q.choices) && q.choices[q.answer] !== undefined)
    }));
  return { lessons: (source.lessons || []).filter((lesson) => lesson && lesson.title), tests };
}

function testPath (test, basePath) {
  return `${String(basePath).replace(/\/+$/, '')}/${encodeURIComponent(test.id)}`;
}

/**
 * Pages served by the qualifications feature, for `GoonSPA#pages()`.
 * @returns {Array<{ path: string, title: string, description: string }>}
 */
function pages (props) {
  const { tests } = load(props.data);
  return [
    { path: props.lessonsPath, title: props.lessonsTitle, description: props.lessonsIntro },
    { path: props.basePath, title: props.title, description: props.intro },
    ...tests.map((test) => ({ path: testPath(test, props.basePath), title: `${test.name} test — ${props.title}`, description: test.tagline || test.name }))
  ];
}

function footer (props) {
  return `<footer>
        <div style="padding-top: 2em;"><a class="footer-login-button" href="${escapeHtml(props.loginPath)}">${props.loginLabel}</a></div>
        ${props.alliance || ''}
        <div><small>${props.copyright}</small></div>
      </footer>`;
}

function options (tests, basePath) {
  return `<div class="qual-options">
        ${tests.map((test) => `<article class="operation-card">
          <h2 class="operation-name">${escapeHtml(test.name)}</h2>
          ${test.unit ? `<p class="operation-tagline">${escapeHtml(test.unit)}</p>` : ''}
          ${test.tagline ? `<p class="operation-summary">${escapeHtml(test.tagline)}</p>` : ''}
          <div class="operation-links"><a class="goon-button" href="${escapeHtml(testPath(test, basePath))}">Take the Test</a></div>
        </article>`).join('\n')}
      </div>`;
}

/**
 * Every `<main>` of the feature: the lessons guide, the tests index, one page per test.
 * Each carries `data-path` / `data-title` for the router.
 */
function render (props) {
  const { lessons, tests } = load(props.data);
  const main = (path, title, body) => `<main class="qual-page" data-path="${escapeHtml(path.toLowerCase())}" data-title="${escapeHtml(title)}">
      ${body}
      ${footer(props)}
    </main>`;
  const lessonHtml = lessons.map((lesson) => `<section class="qual-lesson" id="lesson-${escapeHtml(lesson.id || '')}">
        ${lesson.track && lesson.track !== 'all' ? `<div class="qual-track">${escapeHtml(lesson.track)}</div>` : ''}
        <h2>${escapeHtml(lesson.title)}</h2>
        ${(lesson.body || []).map((p) => `<p>${escapeHtml(p)}</p>`).join('\n')}
        ${lesson.points && lesson.points.length ? `<ul>${lesson.points.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>` : ''}
        ${lesson.source ? `<p class="qual-source">— ${escapeHtml(lesson.source)}</p>` : ''}
      </section>`).join('\n');
  const guide = main(props.lessonsPath, props.lessonsTitle, `<div class="qual-progress"><span></span></div>
      <h1>${escapeHtml(props.lessonsHeading)}</h1>
      <p class="operations-intro">${escapeHtml(props.lessonsIntro)}</p>
      ${lessonHtml}
      <h2 style="text-align: center;">Ready?</h2>
      <p class="operations-intro">Pick a qualification. Questions are drawn at random every time.</p>
      ${options(tests, props.basePath)}`);
  const index = main(props.basePath, props.title, `<h1>${escapeHtml(props.heading)}</h1>
      <p class="operations-intro">${escapeHtml(props.intro)} <a href="${escapeHtml(props.lessonsPath)}">Read the lessons first.</a></p>
      ${options(tests, props.basePath)}`);
  const testPages = tests.map((test) => main(testPath(test, props.basePath), `${test.name} test — ${props.title}`, `<p class="page-back"><a href="${escapeHtml(props.lessonsPath)}">&larr; Lessons</a></p>
      <h1>${escapeHtml(test.name)} qualification</h1>
      <p class="operations-intro">${escapeHtml(test.tagline || '')}</p>
      <form class="qual-test" data-test="${escapeHtml(test.id)}"></form>`));
  return [guide, index, ...testPages].join('\n');
}

/**
 * Inline script: lesson reveal + progress bar, and randomized tests from the embedded JSON.
 */
function script (props) {
  const { tests } = load(props.data);
  const data = JSON.stringify(tests.map((t) => ({ id: t.id, count: t.count || 10, pass: t.pass || 0.8, questions: t.questions })))
    .replace(/</g, '\\u003c');
  return `<script>
    (function () {
      var TESTS = ${data};
      var seen = window.IntersectionObserver ? new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { if (e.isIntersecting) e.target.classList.add('seen'); });
      }, { threshold: 0.2 }) : null;
      document.querySelectorAll('.qual-lesson').forEach(function (el) { if (seen) seen.observe(el); else el.classList.add('seen'); });
      window.addEventListener('scroll', function () {
        document.querySelectorAll('.qual-progress > span').forEach(function (bar) {
          var page = bar.parentNode.parentNode;
          if (page.offsetParent === null) return;
          var max = page.offsetHeight - window.innerHeight;
          var pct = max > 0 ? Math.min(1, Math.max(0, (window.scrollY - page.offsetTop) / max)) : 1;
          bar.style.width = (pct * 100) + '%';
        });
      }, { passive: true });
      function shuffle (list) {
        var a = list.slice();
        for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
        return a;
      }
      function esc (s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
      var ENDPOINT = '/services/qualifications';
      var signedIn = false;
      function testOf (form) { return TESTS.filter(function (t) { return t.id === form.getAttribute('data-test'); })[0]; }
      function render (form, questions, grade, note) {
        form.classList.remove('qual-graded');
        form.innerHTML = (note ? '<p class="operations-intro">' + note + '</p>' : '') + questions.map(function (q, n) {
          return '<fieldset class="qual-question"><legend><strong>' + (n + 1) + '.</strong> ' + esc(q.q) + '</legend>' +
            q.choices.map(function (choice, k) {
              return '<label><input type="radio" name="q' + n + '" value="' + k + '"> ' + esc(choice) + '</label>';
            }).join('') + '<p class="qual-why"></p></fieldset>';
        }).join('') + '<div class="qual-result" hidden></div><p style="text-align:center"><button class="goon-button" type="submit">Grade my test</button> <button class="goon-button qual-retake" type="button">New questions</button></p>';
        form.querySelector('.qual-retake').onclick = function () { build(form); window.scrollTo(0, form.offsetTop - 80); };
        form.onsubmit = function (event) {
          event.preventDefault();
          var sets = form.querySelectorAll('.qual-question');
          var picked = [];
          sets.forEach(function (set) { var c = set.querySelector('input:checked'); picked.push(c ? Number(c.value) : -1); });
          var button = form.querySelector('button[type=submit]');
          button.disabled = true;
          Promise.resolve(grade(picked)).then(function (graded) {
            sets.forEach(function (set, n) {
              var mark = graded.marks[n];
              set.querySelectorAll('label').forEach(function (l, k) {
                l.classList.toggle('picked', k === picked[n]);
                l.classList.toggle('answer', k === mark.answer);
              });
              set.classList.toggle('right', mark.right);
              set.classList.toggle('wrong', !mark.right);
              set.querySelector('.qual-why').textContent = mark.why || '';
            });
            form.classList.add('qual-graded');
            var result = form.querySelector('.qual-result');
            result.hidden = false;
            result.textContent = graded.right + ' / ' + graded.total + (graded.passed ? ' — Passed. Leadership still selects; keep showing up.' : ' — Not yet. Review the lessons and try new questions.') +
              (graded.recorded ? ' Recorded on your profile.' : '');
            button.hidden = true;
          }).catch(function (error) {
            button.disabled = false;
            var result = form.querySelector('.qual-result');
            result.hidden = false;
            result.textContent = (error && error.message) || 'Could not grade that. Try again.';
          });
        };
      }
      function practice (form, test) {
        var questions = shuffle(test.questions).slice(0, Math.min(test.count, test.questions.length)).map(function (q) {
          var order = shuffle(q.choices.map(function (_, i) { return i; }));
          return { q: q.q, choices: order.map(function (i) { return q.choices[i]; }), answer: order.indexOf(q.answer), why: q.why };
        });
        render(form, questions, function (picked) {
          var marks = questions.map(function (q, n) { return { right: picked[n] === q.answer, answer: q.answer, why: q.why }; });
          var right = marks.filter(function (m) { return m.right; }).length;
          return { marks: marks, right: right, total: marks.length, passed: right >= Math.ceil(test.pass * marks.length) };
        }, 'Practice run: <a href="/sessions">sign in</a> to have your result recorded. On Discord, run <code>/qualify</code>.');
      }
      function recorded (form, test) {
        form.innerHTML = '<p style="text-align:center"><button class="goon-button qual-begin" type="button">Start the test</button></p><p class="operations-intro">' + Math.min(test.count, test.questions.length) + ' questions, drawn at random. Your result is recorded on your profile.</p>';
        form.onsubmit = function (event) { event.preventDefault(); };
        form.querySelector('.qual-begin').onclick = function () {
          fetch(ENDPOINT + '/' + encodeURIComponent(test.id) + '/sessions', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' })
            .then(function (r) { return r.json().then(function (body) { if (!r.ok) throw new Error(body.error || 'Could not start'); return body; }); })
            .then(function (session) {
              render(form, session.questions, function (picked) {
                return fetch(ENDPOINT + '/sessions/' + session.id, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: picked }) })
                  .then(function (r) { return r.json().then(function (body) { if (!r.ok) throw new Error(body.error || 'Could not grade'); body.recorded = true; return body; }); });
              });
            })
            .catch(function () { practice(form, test); });
        };
      }
      function build (form) {
        var test = testOf(form);
        if (!test) return;
        if (signedIn) recorded(form, test);
        else practice(form, test);
      }
      document.querySelectorAll('form.qual-test').forEach(build);
      fetch(ENDPOINT, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (body) {
        if (!body || !body.signedIn) return;
        signedIn = true;
        document.querySelectorAll('form.qual-test').forEach(build);
      }).catch(function () {});
    })();
    </script>`;
}

module.exports = { id: 'qualifications', styles: renderCss, render, script, pages, load, testPath };
