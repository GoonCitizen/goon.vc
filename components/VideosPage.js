'use strict';

const clientScript = require('../functions/clientScript');
const escapeHtml = require('../functions/escapeHtml');

/**
 * `/videos` and `/videos/<project id>`: every Clips project as a video. A
 * project is a draft until a render of its current revision finishes; a
 * draft plays here as a low-resolution preview cut live from the clip
 * proxies. Each video exports its timeline for other editors (OpenTimelineIO,
 * CMX 3600 EDL, Final Cut Pro 7 XML, FCPXML), and signed-in members import a
 * timeline from one as a new video or a new revision.
 */

const API = '/services/clips';

function renderStyles () {
  return `
      .videos-page, .video-page { display: none; margin: 0 auto; max-width: 1180px; padding: 0 1em 3em; text-align: left; }
      .videos-page > h1, .videos-page > .operations-intro { text-align: center; }
      .videos-page [hidden], .video-page [hidden] { display: none !important; }
      .videos-grid { display: grid; gap: 1.1em; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); margin: 1.5em 0; }
      .video-card { background: rgba(0, 0, 0, 0.35); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 8px; color: inherit; display: block; overflow: hidden; text-decoration: none; }
      .video-card:hover { border-color: rgba(255, 255, 255, 0.5); }
      .video-card .poster { aspect-ratio: 16 / 9; background: #050505 center / cover no-repeat; position: relative; }
      .video-card .poster video { height: 100%; object-fit: cover; width: 100%; }
      .video-badge { background: rgba(0, 0, 0, 0.75); border: 1px solid rgba(255, 255, 255, 0.35); border-radius: 3px; font-size: 0.75em; font-weight: 700; left: 0.6em; letter-spacing: 0.06em; padding: 0.15em 0.5em; position: absolute; text-transform: uppercase; top: 0.6em; }
      .video-badge.rendered { background: #b0001e; border-color: #b0001e; }
      .video-length { background: rgba(0, 0, 0, 0.75); border-radius: 3px; bottom: 0.6em; font-size: 0.8em; padding: 0.1em 0.4em; position: absolute; right: 0.6em; }
      .video-card .body { padding: 0.7em 0.85em 0.9em; }
      .video-card strong { display: block; }
      .video-muted, .video-card small { color: #999; }
      .video-section { border: 1px solid rgba(255, 255, 255, 0.25); border-radius: 8px; line-height: 1.45; margin: 1.25em 0; padding: 1em; }
      .video-section h2 { font-size: 1.1em; margin: 0 0 0.6em; }
      .video-form { align-items: center; display: flex; flex-wrap: wrap; gap: 0.6em; }
      .video-form input[type=text] { background: #111; border: 1px solid rgba(255, 255, 255, 0.4); border-radius: 4px; color: #fff; flex: 1 1 14em; font: inherit; padding: 0.45em 0.6em; }
      .video-form .goon-button, .video-actions .goon-button { margin: 0; }
      .video-actions { display: flex; flex-wrap: wrap; gap: 0.6em; margin: 1em 0; }
      .video-stage { aspect-ratio: 16 / 9; background: #000; border-radius: 8px; overflow: hidden; position: relative; }
      .video-stage video, .video-stage img { height: 100%; left: 0; object-fit: contain; position: absolute; top: 0; width: 100%; }
      .video-draft-bar { align-items: center; display: flex; gap: 0.8em; margin-top: 0.5em; }
      .video-draft-bar progress { flex: 1; }
      .video-exports { display: grid; gap: 0.5em; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); list-style: none; margin: 0; padding: 0; }
      .video-exports a { border: 1px solid rgba(255, 255, 255, 0.3); border-radius: 6px; color: inherit; display: block; padding: 0.5em 0.7em; text-decoration: none; }
      .video-exports a:hover { border-color: #fff; }
      .video-status { min-height: 1.2em; }
      .video-warnings { color: #e7b34a; }`;
}

/**
 * @param {Object} props
 * @param {string} props.heading Trusted HTML.
 * @param {string} props.intro Trusted HTML.
 * @param {string} props.basePath `/videos`
 * @param {string} props.clipsPath `/clips`
 * @param {string} props.loginPath
 * @returns {string}
 */
function renderHtml (props) {
  const base = escapeHtml(props.basePath);
  const login = escapeHtml(props.loginPath);
  const clips = escapeHtml(props.clipsPath);
  const formats = 'OpenTimelineIO (.otio), CMX 3600 EDL (.edl), Final Cut Pro 7 XML (.xml), or FCPXML (.fcpxml)';
  return `<main id="videos-page" class="videos-page" data-api="${API}" data-base="${base}" data-login="${login}">
      <h1>${props.heading}</h1>
      <p class="operations-intro">${props.intro}</p>
      <p class="video-status" id="videos-status" role="status">Loading videos…</p>
      <div class="videos-grid" id="videos-grid"></div>
      <section class="video-section">
        <h2>Import a timeline</h2>
        <p class="video-muted">Cut in DaVinci Resolve, Premiere Pro, Final Cut Pro, or Kdenlive, then bring the edit back as a new draft. Import ${formats}. Sources are matched to the <a href="${clips}">clip library</a> by the <code>goon-&lt;clip&gt;</code> file names our exports use, or by the original Discord file name.</p>
        <p class="video-muted" id="videos-signin" hidden><a href="${login}">Sign in</a> to import a timeline or start a project.</p>
        <form class="video-form" id="videos-import" hidden>
          <input type="file" name="file" accept=".otio,.edl,.xml,.fcpxml" required aria-label="Timeline file">
          <input type="text" name="name" maxlength="80" placeholder="Name (optional)" aria-label="Video name">
          <button class="goon-button" type="submit">Import</button>
        </form>
        <p class="video-status" id="videos-import-status" role="status"></p>
      </section>
    </main>
    <main id="video-page" class="video-page" data-api="${API}" data-base="${base}" data-login="${login}">
      <p class="page-back"><a href="${base}">&larr; Videos</a></p>
      <h1 id="video-title">Video</h1>
      <p class="video-muted" id="video-meta"></p>
      <p class="video-status" id="video-status" role="status">Loading…</p>
      <ul class="video-warnings" id="video-warnings" hidden></ul>
      <div class="video-stage" id="video-stage">
        <video id="video-player" controls playsinline preload="metadata" hidden></video>
        <video id="video-draft" playsinline preload="auto" hidden></video>
        <img id="video-still" alt="" hidden>
      </div>
      <div class="video-draft-bar" id="video-draft-bar" hidden>
        <button class="goon-button" type="button" id="video-draft-play">Play draft</button>
        <progress id="video-draft-progress" max="1" value="0"></progress>
        <span class="video-muted" id="video-draft-time">0:00</span>
      </div>
      <p class="video-muted" id="video-note"></p>
      <div class="video-actions">
        <a class="goon-button" id="video-edit" href="${clips}">Edit in Clips</a>
        <button class="goon-button" type="button" id="video-render" hidden>Render</button>
        <a class="goon-button" id="video-download" hidden>Download MP4</a>
        <a class="goon-button" id="video-sources" hidden>Sources</a>
      </div>
      <section class="video-section">
        <h2>Open in another editor</h2>
        <p class="video-muted">Download the timeline, then point your editor at the media: every source is named <code>goon-&lt;clip&gt;</code> and linked from the file, so relinking by name finds it.</p>
        <ul class="video-exports" id="video-exports"></ul>
      </section>
      <section class="video-section">
        <h2>Import a new cut</h2>
        <p class="video-muted">Replace this video's program with a timeline from another editor. It is saved as a new revision; the old ones are kept.</p>
        <p class="video-muted" id="video-signin" hidden><a href="${login}">Sign in</a> to import a cut or render.</p>
        <form class="video-form" id="video-import" hidden>
          <input type="file" name="file" accept=".otio,.edl,.xml,.fcpxml" required aria-label="Timeline file">
          <button class="goon-button" type="submit">Import as a new revision</button>
        </form>
        <p class="video-status" id="video-import-status" role="status"></p>
      </section>
    </main>`;
}

function renderScript () {
  return CLIENT.tag();
}

function client () {
  var index = document.getElementById('videos-page');
  var detail = document.getElementById('video-page');
  if (!index || !detail) return;
  var api = index.getAttribute('data-api') || '/services/clips';
  var base = String(index.getAttribute('data-base') || '/videos').replace(/\/+$/, '');
  var path = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  var onIndex = path.toLowerCase() === base.toLowerCase();
  var videoId = path.toLowerCase().indexOf(base.toLowerCase() + '/') === 0 ? decodeURIComponent(path.slice(base.length + 1).split('/')[0]) : '';
  if (!onIndex && !videoId) return;
  var WARNINGS_KEY = 'goon.videos.import';

  function $ (id) { return document.getElementById(id); }

  function text (id, value) {
    var el = $(id);
    if (el) el.textContent = value || '';
  }

  function call (url, opts) {
    var options = opts || {};
    var headers = { Accept: 'application/json' };
    var body = null;
    if (options.file) {
      headers['Content-Type'] = 'application/octet-stream';
      body = options.file;
    } else if (options.body) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
    return window.fetch(url, { cache: 'no-store', credentials: 'same-origin', method: options.method || 'GET', headers: headers, body: body }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) { return { ok: res.ok, status: res.status, j: j }; });
    });
  }

  function clock (seconds) {
    var s = Math.max(0, Math.round(Number(seconds) || 0));
    var m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }

  function when (iso) {
    var date = new Date(iso);
    return isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function statusLabel (video) {
    if (video.status === 'rendered') return 'Video';
    if (video.status === 'rendering') return 'Rendering ' + Math.round((video.progress || 0) * 100) + '%';
    return 'Draft';
  }

  function posterStyle (el, poster) {
    if (!poster || !poster.url) return;
    var t = poster.thumbs || { every: 1, count: 1, columns: 1, rows: 1 };
    var frame = Math.min((t.count || 1) - 1, Math.max(0, Math.floor((Number(poster.at) || 0) / (t.every || 1))));
    var col = frame % (t.columns || 1);
    var row = Math.floor(frame / (t.columns || 1));
    el.style.backgroundImage = 'url("' + poster.url + '")';
    el.style.backgroundSize = ((t.columns || 1) * 100) + '% ' + ((t.rows || 1) * 100) + '%';
    el.style.backgroundPosition = ((t.columns || 1) > 1 ? (col / (t.columns - 1)) * 100 : 0) + '% ' + ((t.rows || 1) > 1 ? (row / (t.rows - 1)) * 100 : 0) + '%';
  }

  function signedIn () {
    return call('/services/members/session').then(function (r) { return !!(r.ok && r.j && r.j.member); }).catch(function () { return false; });
  }

  function importFile (form, url, statusId, done) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var input = form.elements.namedItem('file');
      var named = form.elements.namedItem('name');
      var file = input && input.files && input.files[0];
      if (!file) return;
      var query = 'filename=' + encodeURIComponent(file.name);
      if (named && named.value) query += '&name=' + encodeURIComponent(named.value);
      var extra = typeof url === 'function' ? url() : url;
      text(statusId, 'Importing ' + file.name + '…');
      call(extra + (extra.indexOf('?') < 0 ? '?' : '&') + query, { method: 'POST', file: file }).then(function (r) {
        if (r.status === 401) return text(statusId, 'Sign in to import.');
        if (!r.ok) return text(statusId, (r.j && r.j.error) || 'Could not import that file.');
        try { window.sessionStorage.setItem(WARNINGS_KEY, JSON.stringify({ id: r.j.project.id, format: r.j.format, warnings: r.j.warnings || [] })); } catch (_) {}
        done(r.j.project);
      }).catch(function () { text(statusId, 'Could not import that file.'); });
    });
  }

  // ---------------------------------------------------------------- index

  function showIndex () {
    signedIn().then(function (yes) {
      $('videos-signin').hidden = yes;
      $('videos-import').hidden = !yes;
    });
    importFile($('videos-import'), api + '/projects/import', 'videos-import-status', function (project) {
      window.location.href = project.videoPath || (base + '/' + project.id);
    });
    call(api + '/videos').then(function (r) {
      if (!r.ok) return text('videos-status', (r.j && r.j.error) || 'Could not load videos.');
      var videos = (r.j && r.j.videos) || [];
      text('videos-status', videos.length ? '' : 'No videos yet. Start a project from a session in the clip library, or import a timeline.');
      var grid = $('videos-grid');
      grid.textContent = '';
      videos.forEach(function (video) {
        var card = document.createElement('a');
        card.className = 'video-card';
        card.href = video.videoPath || (base + '/' + video.id);
        var poster = document.createElement('div');
        poster.className = 'poster';
        posterStyle(poster, video.poster);
        var badge = document.createElement('span');
        badge.className = 'video-badge' + (video.status === 'rendered' ? ' rendered' : '');
        badge.textContent = statusLabel(video);
        poster.appendChild(badge);
        var length = document.createElement('span');
        length.className = 'video-length';
        length.textContent = clock((video.durationMs || 0) / 1000);
        poster.appendChild(length);
        card.appendChild(poster);
        var body = document.createElement('div');
        body.className = 'body';
        var name = document.createElement('strong');
        name.textContent = video.name;
        body.appendChild(name);
        var small = document.createElement('small');
        small.textContent = [
          video.segments + ' cut' + (video.segments === 1 ? '' : 's'),
          (video.pilots || []).slice(0, 3).join(', '),
          'r' + video.revision + ' · ' + when(video.updatedAt)
        ].filter(Boolean).join(' · ');
        body.appendChild(small);
        card.appendChild(body);
        grid.appendChild(card);
      });
    }).catch(function () { text('videos-status', 'Could not load videos.'); });
  }

  // ---------------------------------------------------------------- draft preview

  function draftPlayer (video, deferred) {
    var picture = [];
    var overlays = [];
    var at = 0;
    (video.segments || []).forEach(function (segment) {
      var clip = video.clips[segment.clipId];
      if (!clip || !clip.proxyUrl) return;
      var length = Math.max(0, segment.out - segment.in);
      if (segment.at !== undefined && segment.at !== null) {
        overlays.push({ clip: clip, segment: segment, start: Number(segment.at), end: Number(segment.at) + length, audio: null });
      } else {
        picture.push({ clip: clip, segment: segment, start: at, end: at + length });
        at += length;
      }
    });
    var total = overlays.reduce(function (end, row) { return Math.max(end, row.end); }, at);
    var player = $('video-draft');
    var still = $('video-still');
    var state = { playing: false, t: 0, index: -1, wall: 0 };
    var raf = null;

    function seg (t) {
      for (var i = 0; i < picture.length; i++) if (t < picture[i].end) return i;
      return -1;
    }

    function show (i, t) {
      var row = picture[i];
      state.index = i;
      if (!row) {
        player.hidden = true;
        still.hidden = true;
        return;
      }
      if (row.clip.media === 'image') {
        player.pause();
        player.hidden = true;
        still.hidden = false;
        if (still.getAttribute('src') !== row.clip.proxyUrl) still.src = row.clip.proxyUrl;
        return;
      }
      still.hidden = true;
      player.hidden = false;
      var offset = row.segment.in + (t - row.start);
      player.muted = row.segment.audio === 'mute';
      player.volume = Math.min(1, Number(row.segment.volume) || 1);
      if (player.getAttribute('src') !== row.clip.proxyUrl) {
        player.src = row.clip.proxyUrl;
        player.addEventListener('loadedmetadata', function once () {
          player.removeEventListener('loadedmetadata', once);
          player.currentTime = offset;
          if (state.playing) player.play().catch(function () {});
        });
      } else {
        if (Math.abs(player.currentTime - offset) > 0.3) player.currentTime = offset;
        if (state.playing && player.paused) player.play().catch(function () {});
      }
    }

    function voices (t) {
      overlays.forEach(function (row) {
        var inside = state.playing && t >= row.start && t < row.end;
        if (!inside) {
          if (row.audio && !row.audio.paused) row.audio.pause();
          return;
        }
        if (!row.audio) {
          row.audio = new window.Audio(row.clip.proxyUrl);
          row.audio.preload = 'auto';
        }
        row.audio.muted = row.segment.audio === 'mute';
        row.audio.volume = Math.min(1, Number(row.segment.volume) || 1);
        var offset = row.segment.in + (t - row.start);
        if (row.audio.paused) {
          row.audio.currentTime = offset;
          row.audio.play().catch(function () {});
        }
      });
    }

    function report () {
      $('video-draft-progress').value = total ? state.t / total : 0;
      text('video-draft-time', clock(state.t) + ' / ' + clock(total));
      $('video-draft-play').textContent = state.playing ? 'Pause' : (state.t > 0 && state.t < total ? 'Resume draft' : 'Play draft');
    }

    function tick () {
      raf = null;
      if (!state.playing) return;
      var row = picture[state.index];
      var now = window.performance.now();
      if (row && row.clip.media !== 'image' && !player.paused && player.getAttribute('src') === row.clip.proxyUrl) {
        state.t = row.start + Math.max(0, player.currentTime - row.segment.in);
      } else {
        state.t += (now - state.wall) / 1000;
      }
      state.wall = now;
      if (row && state.t >= row.end - 0.02) state.t = row.end;
      if (state.t >= total) {
        stop(true);
        return;
      }
      var i = seg(state.t);
      if (i !== state.index) show(i, state.t);
      voices(state.t);
      report();
      raf = window.requestAnimationFrame(tick);
    }

    function stop (ended) {
      state.playing = false;
      player.pause();
      voices(state.t);
      if (ended) state.t = 0;
      report();
    }

    $('video-draft-play').addEventListener('click', function () {
      if (state.playing) return stop(false);
      state.playing = true;
      state.wall = window.performance.now();
      show(seg(state.t), state.t);
      report();
      if (!raf) raf = window.requestAnimationFrame(tick);
    });
    $('video-draft-progress').addEventListener('click', function (event) {
      var rect = event.currentTarget.getBoundingClientRect();
      state.t = Math.max(0, Math.min(total - 0.01, (event.clientX - rect.left) / rect.width * total));
      overlays.forEach(function (row) { if (row.audio) row.audio.pause(); });
      show(seg(state.t), state.t);
      voices(state.t);
      report();
    });
    if (!deferred) show(seg(0), 0);
    report();
    return { total: total, missing: (video.segments || []).length - picture.length - overlays.length };
  }

  // ---------------------------------------------------------------- one video

  function showVideo () {
    var pollTimer = null;
    var mine = false;

    function load () {
      return call(api + '/videos/' + encodeURIComponent(videoId)).then(function (r) {
        if (r.status === 404) {
          text('video-title', 'No such video');
          text('video-status', 'This video does not exist, or was never saved.');
          $('video-stage').hidden = true;
          return null;
        }
        if (!r.ok) {
          text('video-status', (r.j && r.j.error) || 'Could not load this video.');
          return null;
        }
        return r.j;
      });
    }

    function draw (video, first) {
      text('video-title', video.name);
      document.title = video.name + ' — Videos';
      text('video-status', '');
      text('video-meta', [
        statusLabel(video),
        clock((video.durationMs || 0) / 1000),
        video.segments.length + ' cut' + (video.segments.length === 1 ? '' : 's'),
        (video.pilots || []).length ? 'with ' + video.pilots.join(', ') : '',
        'revision ' + video.revision + (video.updatedBy ? ' by ' + video.updatedBy : '') + ', ' + when(video.updatedAt)
      ].filter(Boolean).join(' · '));
      $('video-edit').href = video.editPath;
      var rendered = video.video && video.video.fileUrl;
      var player = $('video-player');
      if (rendered) {
        if (player.getAttribute('src') !== video.video.fileUrl) player.src = video.video.fileUrl;
        player.hidden = false;
        $('video-download').hidden = false;
        $('video-download').href = video.video.fileUrl;
        $('video-sources').hidden = false;
        $('video-sources').href = video.video.sourcesUrl;
      }
      var note = '';
      if (video.status === 'rendered') note = 'Rendered at full resolution from the originals.';
      else if (rendered) note = 'This is the render of revision ' + video.video.revision + '. The draft has changed since: render again to update it.';
      else if (video.status === 'rendering') note = 'Rendering ' + Math.round((video.progress || 0) * 100) + '%. Until it finishes, the draft plays below at preview quality.';
      else note = 'This is a draft: it plays at preview quality, cut live from the clip proxies. Render it for the full-resolution video.';
      text('video-note', note);
      if (first) {
        if (!rendered || video.status !== 'rendered') {
          var draft = draftPlayer(video, !!rendered);
          $('video-draft-bar').hidden = !draft.total;
          if (!rendered) $('video-stage').hidden = !draft.total;
          if (rendered) {
            // A render is up; the draft plays under it when asked.
            $('video-draft-play').addEventListener('click', function () { player.pause(); player.hidden = true; });
          }
          if (draft.missing > 0) text('video-status', draft.missing + ' clip' + (draft.missing === 1 ? ' is' : 's are') + ' still being processed and left out of the preview.');
        }
        var list = $('video-exports');
        list.textContent = '';
        (video.exports || []).forEach(function (row) {
          var li = document.createElement('li');
          var a = document.createElement('a');
          a.href = row.url;
          a.setAttribute('download', '');
          var strong = document.createElement('strong');
          strong.textContent = row.label + ' (.' + row.ext + ')';
          a.appendChild(strong);
          a.appendChild(document.createElement('br'));
          var small = document.createElement('small');
          small.className = 'video-muted';
          small.textContent = row.editors;
          a.appendChild(small);
          li.appendChild(a);
          list.appendChild(li);
        });
      }
      $('video-render').hidden = !mine || !video.segments.length || video.status === 'rendered' || video.status === 'rendering';
      if (video.status === 'rendering' && !pollTimer) {
        pollTimer = window.setTimeout(function () {
          pollTimer = null;
          load().then(function (next) { if (next) draw(next, next.status === 'rendered' && video.status !== 'rendered'); });
        }, 4000);
      }
    }

    try {
      var saved = JSON.parse(window.sessionStorage.getItem(WARNINGS_KEY) || 'null');
      if (saved && saved.id === videoId) {
        window.sessionStorage.removeItem(WARNINGS_KEY);
        var box = $('video-warnings');
        (saved.warnings || []).forEach(function (warning) {
          var li = document.createElement('li');
          li.textContent = warning;
          box.appendChild(li);
        });
        box.hidden = !(saved.warnings || []).length;
        text('video-import-status', 'Imported from ' + saved.format.toUpperCase() + '.');
      }
    } catch (_) {}

    var current = null;
    Promise.all([load(), signedIn()]).then(function (results) {
      mine = results[1];
      $('video-signin').hidden = mine;
      $('video-import').hidden = !mine;
      current = results[0];
      if (current) draw(current, true);
    });

    importFile($('video-import'), function () {
      return api + '/projects/' + encodeURIComponent(videoId) + '/import' + (current ? '?revision=' + current.revision : '');
    }, 'video-import-status', function () {
      window.location.reload();
    });

    $('video-render').addEventListener('click', function () {
      text('video-status', 'Queuing the render…');
      call(api + '/projects/' + encodeURIComponent(videoId) + '/renders', { method: 'POST', body: {} }).then(function (r) {
        if (r.status === 401) return text('video-status', 'Sign in to render.');
        if (!r.ok) return text('video-status', (r.j && r.j.error) || 'Could not start the render.');
        text('video-status', 'Render queued. The originals are cut at full resolution.');
        load().then(function (next) { if (next) draw(next, false); });
      });
    });
  }

  if (onIndex) showIndex();
  else showVideo();
}

const CLIENT = clientScript('/scripts/videos.js', client, __filename);

module.exports = {
  id: 'videos-page',
  API,
  client: CLIENT,
  styles: renderStyles,
  render: renderHtml,
  script: renderScript
};
