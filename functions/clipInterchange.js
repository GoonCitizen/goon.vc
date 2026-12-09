'use strict';

/**
 * Clip projects to and from the timeline formats other video editors read:
 *
 * - `otio`   OpenTimelineIO JSON (DaVinci Resolve, Premiere Pro, Kdenlive, Nuke Studio)
 * - `edl`    CMX 3600 edit decision list (nearly every editor; one picture track, A2 for voice)
 * - `xmeml`  Final Cut Pro 7 XML (Premiere Pro, DaVinci Resolve, Kdenlive, Avid via conversion)
 * - `fcpxml` Final Cut Pro X XML 1.10 (Final Cut Pro, DaVinci Resolve)
 *
 * A project is a picture program (video clips and screenshots, one after
 * another) plus voice overlays placed at `at` seconds. Every export names
 * each source `goon-<clip id>.<ext>` and points at its goon.vc media URL, so
 * an editor can relink by name and an import can find the clip again; our
 * own exports also carry the clip id, audio, and volume (OTIO metadata, EDL
 * `* GOON CLIP:` comments). Imports resolve sources by clip id, goon.vc media
 * URL, `goon-<id>` file name, or the original Discord file name, and skip
 * (with a warning) what they can't find. Pure: no I/O.
 */

const FORMATS = {
  otio: { id: 'otio', ext: 'otio', type: 'application/json; charset=utf-8', label: 'OpenTimelineIO', editors: 'DaVinci Resolve, Premiere Pro, Kdenlive' },
  edl: { id: 'edl', ext: 'edl', type: 'text/plain; charset=utf-8', label: 'CMX 3600 EDL', editors: 'almost every editor' },
  xmeml: { id: 'xmeml', ext: 'xml', type: 'application/xml; charset=utf-8', label: 'Final Cut Pro 7 XML', editors: 'Premiere Pro, DaVinci Resolve, Kdenlive' },
  fcpxml: { id: 'fcpxml', ext: 'fcpxml', type: 'application/xml; charset=utf-8', label: 'FCPXML', editors: 'Final Cut Pro, DaVinci Resolve' }
};

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

function fail (status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function round3 (value) {
  return Math.round(value * 1000) / 1000;
}

// ------------------------------------------------------------------ model

function mediaKind (clip) {
  return clip && (clip.media === 'image' || clip.media === 'audio') ? clip.media : 'video';
}

/**
 * The program as frames: picture events back to back, overlays at `at`,
 * each overlay on the first lane free at its start.
 */
function layout (segments, clipsById, fps) {
  const frames = (s) => Math.max(0, Math.round(Number(s) * fps));
  const picture = [];
  const overlays = [];
  let rec = 0;
  for (const segment of segments || []) {
    const clip = clipsById[segment.clipId];
    if (!clip) continue;
    const srcIn = frames(segment.in);
    const length = Math.max(1, frames(segment.out) - srcIn);
    const event = {
      segment,
      clip,
      kind: mediaKind(clip),
      srcIn,
      srcOut: srcIn + length,
      length,
      audio: segment.audio === 'mute' ? 'mute' : 'on',
      volume: Number.isFinite(Number(segment.volume)) ? Number(segment.volume) : 1
    };
    if (event.kind === 'audio') {
      event.recIn = frames(segment.at);
      event.recOut = event.recIn + length;
      overlays.push(event);
    } else {
      event.recIn = rec;
      event.recOut = rec + length;
      rec = event.recOut;
      picture.push(event);
    }
  }
  const lanes = [];
  for (const event of overlays.slice().sort((a, b) => a.recIn - b.recIn)) {
    let lane = lanes.findIndex((end) => end <= event.recIn);
    if (lane < 0) lane = lanes.push(0) - 1;
    lanes[lane] = event.recOut;
    event.lane = lane;
  }
  const end = Math.max(rec, ...overlays.map((event) => event.recOut), 0);
  return { picture, overlays, lanes: lanes.length, pictureEnd: rec, end };
}

function mediaName (clip) {
  return clip.mediaName || `goon-${clip.id}.${mediaKind(clip) === 'audio' ? 'm4a' : mediaKind(clip) === 'image' ? 'jpg' : 'mp4'}`;
}

function clipLength (clip, fps) {
  return Math.max(1, Math.round((Number(clip.durationMs) || 0) / 1000 * fps));
}

function timecode (frames, fps) {
  const f = Math.max(0, Math.round(frames));
  const pad = (n) => String(n).padStart(2, '0');
  const ff = f % fps;
  const total = Math.floor(f / fps);
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}:${pad(ff)}`;
}

function xml (value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// ------------------------------------------------------------------ export

function rationalTime (frames, fps) {
  return { OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: frames };
}

function timeRange (start, duration, fps) {
  return { OTIO_SCHEMA: 'TimeRange.1', start_time: rationalTime(start, fps), duration: rationalTime(duration, fps) };
}

function otioItem (schema, name, range, extra = {}) {
  return Object.assign({ OTIO_SCHEMA: schema, name, source_range: range, effects: [], markers: [], enabled: true, metadata: {} }, extra);
}

function otioClip (event, fps, enabled = true) {
  const clip = event.clip;
  return otioItem('Clip.2', mediaName(clip), timeRange(event.srcIn, event.length, fps), {
    enabled,
    media_references: {
      DEFAULT_MEDIA: {
        OTIO_SCHEMA: 'ExternalReference.1',
        name: mediaName(clip),
        target_url: clip.mediaUrl || mediaName(clip),
        available_range: event.kind === 'image' ? null : timeRange(0, clipLength(clip, fps), fps),
        available_image_bounds: null,
        metadata: {}
      }
    },
    active_media_reference_key: 'DEFAULT_MEDIA',
    metadata: { goon_vc: { clip: clip.id, media: event.kind, author: clip.author || null, audio: event.audio, volume: event.volume } }
  });
}

function otioTrack (name, kind, children) {
  return { OTIO_SCHEMA: 'Track.1', name, kind, children, source_range: null, effects: [], markers: [], enabled: true, metadata: {} };
}

function otioGap (frames, fps) {
  return otioItem('Gap.1', '', timeRange(0, frames, fps));
}

/** Lay events out on a track with gaps between them. */
function otioLane (events, fps) {
  const children = [];
  let at = 0;
  for (const event of events.slice().sort((a, b) => a.recIn - b.recIn)) {
    if (event.recIn > at) children.push(otioGap(event.recIn - at, fps));
    children.push(otioClip(event, fps));
    at = event.recOut;
  }
  return children;
}

function exportOtio (project, model, options) {
  const { fps } = options;
  const pictureAudio = model.picture.map((event) => event.kind === 'video' && event.clip.hasAudio !== false
    ? otioClip(event, fps, event.audio !== 'mute')
    : otioGap(event.length, fps));
  const tracks = [otioTrack('V1', 'Video', model.picture.map((event) => otioClip(event, fps)))];
  if (model.picture.length) tracks.push(otioTrack('A1', 'Audio', pictureAudio));
  for (let lane = 0; lane < model.lanes; lane++) {
    tracks.push(otioTrack(`Voice ${lane + 1}`, 'Audio', otioLane(model.overlays.filter((event) => event.lane === lane), fps)));
  }
  const timeline = {
    OTIO_SCHEMA: 'Timeline.1',
    name: project.name,
    global_start_time: rationalTime(0, fps),
    metadata: { goon_vc: { project: project.id, revision: project.revision, url: options.projectUrl || null, notes: project.notes || '' } },
    tracks: { OTIO_SCHEMA: 'Stack.1', name: 'tracks', children: tracks, source_range: null, effects: [], markers: [], enabled: true, metadata: {} }
  };
  return JSON.stringify(timeline, null, 2) + '\n';
}

function edlReel () {
  return `AX`.padEnd(8);
}

function exportEdl (project, model, options) {
  const { fps } = options;
  const title = String(project.name || 'goon.vc').replace(/[\r\n]+/g, ' ').slice(0, 70);
  const lines = [`TITLE: ${title}`, 'FCM: NON-DROP FRAME', ''];
  let number = 0;
  const event = (row, channel) => {
    number += 1;
    const clip = row.clip;
    lines.push(`${String(number).padStart(3, '0')}  ${edlReel(number)} ${channel.padEnd(5)} C        ${timecode(row.srcIn, fps)} ${timecode(row.srcOut, fps)} ${timecode(row.recIn, fps)} ${timecode(row.recOut, fps)}`);
    lines.push(`* FROM CLIP NAME: ${mediaName(clip)}`);
    if (clip.mediaUrl) lines.push(`* SOURCE FILE: ${clip.mediaUrl}`);
    lines.push(`* GOON CLIP: ${clip.id} AUDIO: ${row.audio} VOLUME: ${round3(row.volume)}`);
    lines.push('');
  };
  for (const row of model.picture) {
    event(row, row.kind === 'video' && row.audio !== 'mute' && row.clip.hasAudio !== false ? 'B' : 'V');
  }
  for (const row of model.overlays.slice().sort((a, b) => a.recIn - b.recIn)) event(row, 'A2');
  return lines.join('\r\n');
}

function xmemlRate (fps) {
  return `<rate><timebase>${fps}</timebase><ntsc>FALSE</ntsc></rate>`;
}

function exportXmeml (project, model, options) {
  const { fps, width, height } = options;
  const files = new Map();
  const fileXml = (clip) => {
    if (files.has(clip.id)) return `<file id="${files.get(clip.id)}"/>`;
    const id = `file-${files.size + 1}`;
    files.set(clip.id, id);
    const kind = mediaKind(clip);
    const video = kind === 'audio' ? '' : `<video><samplecharacteristics>${xmemlRate(fps)}<width>${clip.width || width}</width><height>${clip.height || height}</height></samplecharacteristics></video>`;
    const audio = kind === 'image' || clip.hasAudio === false ? '' : '<audio><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics><channelcount>2</channelcount></audio>';
    return `<file id="${id}"><name>${xml(mediaName(clip))}</name><pathurl>${xml(clip.mediaUrl || mediaName(clip))}</pathurl>${xmemlRate(fps)}<duration>${clipLength(clip, fps)}</duration><media>${video}${audio}</media></file>`;
  };
  const levels = (volume) => `<filter><effect><name>Audio Levels</name><effectid>audiolevels</effectid><effectcategory>audiolevels</effectcategory><effecttype>audiolevels</effecttype><mediatype>audio</mediatype><parameter><parameterid>level</parameterid><name>Level</name><valuemin>0</valuemin><valuemax>3.98109</valuemax><value>${round3(Math.min(3.98109, volume))}</value></parameter></effect></filter>`;
  const item = (id, row, { audio = false, enabled = true, links = '' } = {}) => `
          <clipitem id="${id}">
            <name>${xml(mediaName(row.clip))}</name>
            <enabled>${enabled ? 'TRUE' : 'FALSE'}</enabled>
            <duration>${row.kind === 'image' ? row.length : clipLength(row.clip, options.fps)}</duration>
            ${xmemlRate(fps)}
            <start>${row.recIn}</start>
            <end>${row.recOut}</end>
            <in>${row.srcIn}</in>
            <out>${row.srcOut}</out>
            ${fileXml(row.clip)}${audio ? `
            <sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>
            ${levels(row.volume)}` : ''}${links}
          </clipitem>`;
  const link = (ref, mediatype, track, index) => `
            <link><linkclipref>${ref}</linkclipref><mediatype>${mediatype}</mediatype><trackindex>${track}</trackindex><clipindex>${index}</clipindex></link>`;
  const pictureItems = [];
  const pictureAudio = [];
  model.picture.forEach((row, index) => {
    const withAudio = row.kind === 'video' && row.clip.hasAudio !== false;
    const audioIndex = pictureAudio.length + 1;
    const links = withAudio ? link(`clipitem-v${index + 1}`, 'video', 1, index + 1) + link(`clipitem-a${index + 1}`, 'audio', 1, audioIndex) : '';
    pictureItems.push(item(`clipitem-v${index + 1}`, row, { links }));
    if (withAudio) pictureAudio.push(item(`clipitem-a${index + 1}`, row, { audio: true, enabled: row.audio !== 'mute', links }));
  });
  const audioTracks = [`
        <track>${pictureAudio.join('')}
        </track>`];
  for (let lane = 0; lane < model.lanes; lane++) {
    const rows = model.overlays.filter((row) => row.lane === lane);
    audioTracks.push(`
        <track>${rows.map((row, index) => item(`clipitem-o${lane + 1}-${index + 1}`, row, { audio: true, enabled: row.audio !== 'mute' })).join('')}
        </track>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="5">
  <sequence id="sequence-1">
    <name>${xml(project.name)}</name>
    <duration>${model.end}</duration>
    ${xmemlRate(fps)}
    <timecode>${xmemlRate(fps)}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>
    <media>
      <video>
        <format><samplecharacteristics>${xmemlRate(fps)}<width>${width}</width><height>${height}</height><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></format>
        <track>${pictureItems.join('')}
        </track>
      </video>
      <audio>
        <numOutputChannels>2</numOutputChannels>${audioTracks.join('')}
      </audio>
    </media>
  </sequence>
</xmeml>
`;
}

function fcpTime (frames, fps) {
  if (!frames) return '0s';
  if (frames % fps === 0) return `${frames / fps}s`;
  return `${frames}/${fps}s`;
}

function exportFcpxml (project, model, options) {
  const { fps, width, height } = options;
  const assets = new Map();
  const resources = [`<format id="r1" name="FFVideoFormat${height}p${fps}" frameDuration="${fcpTime(1, fps)}" width="${width}" height="${height}"/>`];
  const assetId = (clip) => {
    if (assets.has(clip.id)) return assets.get(clip.id);
    const id = `r${assets.size + 2}`;
    assets.set(clip.id, id);
    const kind = mediaKind(clip);
    const hasVideo = kind !== 'audio';
    const hasAudio = kind !== 'image' && clip.hasAudio !== false;
    const duration = kind === 'image' ? '0s' : fcpTime(clipLength(clip, fps), fps);
    resources.push(`<asset id="${id}" name="${xml(mediaName(clip))}" uid="goon-${xml(clip.id)}" start="0s" duration="${duration}" hasVideo="${hasVideo ? 1 : 0}" hasAudio="${hasAudio ? 1 : 0}"${hasVideo ? ' format="r1"' : ''}${hasAudio ? ' audioSources="1" audioChannels="2" audioRate="48000"' : ''}><media-rep kind="original-media" src="${xml(clip.mediaUrl || mediaName(clip))}"/></asset>`);
    return id;
  };
  const volume = (row) => {
    if (row.audio === 'mute') return '<adjust-volume amount="-96dB"/>';
    if (Math.abs(row.volume - 1) < 0.001) return '';
    const db = row.volume <= 0 ? -96 : Math.max(-96, 20 * Math.log10(row.volume));
    return `<adjust-volume amount="${round3(db)}dB"/>`;
  };
  // Connected voice hangs off the spine item it starts over; past the end of
  // the picture, a gap carries it.
  const spine = model.picture.map((row) => ({ row, recIn: row.recIn, recOut: row.recOut, start: row.srcIn, children: [] }));
  if (model.end > model.pictureEnd) spine.push({ gap: true, recIn: model.pictureEnd, recOut: model.end, start: 0, children: [] });
  for (const row of model.overlays) {
    const parent = spine.find((item) => row.recIn >= item.recIn && row.recIn < item.recOut) || spine[spine.length - 1];
    if (!parent) continue;
    const offset = parent.start + (row.recIn - parent.recIn);
    parent.children.push(`<asset-clip ref="${assetId(row.clip)}" lane="-${row.lane + 1}" offset="${fcpTime(offset, fps)}" name="${xml(mediaName(row.clip))}" start="${fcpTime(row.srcIn, fps)}" duration="${fcpTime(row.length, fps)}" audioRole="dialogue">${volume(row)}</asset-clip>`);
  }
  const items = spine.map((item) => {
    const timing = `offset="${fcpTime(item.recIn, fps)}" start="${fcpTime(item.start, fps)}" duration="${fcpTime(item.recOut - item.recIn, fps)}"`;
    const children = item.children.join('');
    if (item.gap) return `<gap name="Gap" ${timing}>${children}</gap>`;
    const { row } = item;
    const ref = assetId(row.clip);
    if (row.kind === 'image') return `<video ref="${ref}" name="${xml(mediaName(row.clip))}" ${timing}>${children}</video>`;
    return `<asset-clip ref="${ref}" name="${xml(mediaName(row.clip))}" ${timing} format="r1" tcFormat="NDF">${volume(row)}${children}</asset-clip>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    ${resources.join('\n    ')}
  </resources>
  <library>
    <event name="goon.vc">
      <project name="${xml(project.name)}">
        <sequence format="r1" duration="${fcpTime(model.end, fps)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
            ${items.join('\n            ')}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
}

/**
 * @param {string} format one of {@link FORMATS}
 * @param {Object} project `{ id, name, revision, notes, segments }`
 * @param {Object<string, Object>} clipsById public clips (`media`, `durationMs`, `hasAudio`, `width`, `height`), plus `mediaName` / `mediaUrl`
 * @param {Object} [options] `{ fps, width, height, projectUrl }`
 * @returns {{ body: string, type: string, filename: string }}
 */
function exportProject (format, project, clipsById, options = {}) {
  const spec = FORMATS[format];
  if (!spec) throw fail(400, `Export as ${Object.keys(FORMATS).join(', ')}.`);
  const settings = Object.assign({ fps: 30, width: 1920, height: 1080 }, options);
  settings.fps = Math.max(1, Math.round(Number(settings.fps) || 30));
  const model = layout(project.segments, clipsById, settings.fps);
  const writer = { otio: exportOtio, edl: exportEdl, xmeml: exportXmeml, fcpxml: exportFcpxml }[format];
  const base = String(project.name || 'project').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'project';
  return { body: writer(project, model, settings), type: spec.type, filename: `${base}-r${project.revision || 1}.${spec.ext}` };
}

// ------------------------------------------------------------------ XML

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities (value) {
  return String(value).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, code) ? ENTITIES[code] : whole;
  });
}

/**
 * A small, forgiving XML reader: elements, attributes, and text. No DTDs,
 * namespaces are kept in names.
 * @param {string} source
 * @returns {{ name: string, attrs: Object, children: Array, text: string }}
 */
function parseXml (source) {
  const root = { name: '#document', attrs: {}, children: [], text: '' };
  const stack = [root];
  const src = String(source);
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    const textEnd = lt < 0 ? src.length : lt;
    if (textEnd > i) stack[stack.length - 1].text += decodeEntities(src.slice(i, textEnd));
    if (lt < 0) break;
    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      i = end < 0 ? src.length : end + 3;
    } else if (src.startsWith('<![CDATA[', lt)) {
      const end = src.indexOf(']]>', lt + 9);
      stack[stack.length - 1].text += src.slice(lt + 9, end < 0 ? src.length : end);
      i = end < 0 ? src.length : end + 3;
    } else if (src[lt + 1] === '?' || src[lt + 1] === '!') {
      // Declarations and DOCTYPE (with an internal subset, if any).
      let depth = 0;
      let j = lt + 1;
      for (; j < src.length; j++) {
        if (src[j] === '[') depth += 1;
        else if (src[j] === ']') depth -= 1;
        else if (src[j] === '>' && depth <= 0) break;
      }
      i = j + 1;
    } else if (src[lt + 1] === '/') {
      const end = src.indexOf('>', lt);
      const name = src.slice(lt + 2, end < 0 ? src.length : end).trim();
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) {
          stack.length = k;
          break;
        }
      }
      i = end < 0 ? src.length : end + 1;
    } else {
      let j = lt + 1;
      let quote = null;
      for (; j < src.length; j++) {
        const c = src[j];
        if (quote) {
          if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '>') break;
      }
      let body = src.slice(lt + 1, j);
      const selfClosing = body.endsWith('/');
      if (selfClosing) body = body.slice(0, -1);
      const nameMatch = /^[^\s/>]+/.exec(body);
      if (!nameMatch) throw fail(400, 'This file is not well-formed XML.');
      const node = { name: nameMatch[0], attrs: {}, children: [], text: '' };
      const attr = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let m;
      const rest = body.slice(nameMatch[0].length);
      while ((m = attr.exec(rest))) node.attrs[m[1]] = decodeEntities(m[3] !== undefined ? m[3] : m[4]);
      stack[stack.length - 1].children.push(node);
      if (!selfClosing) stack.push(node);
      i = j + 1;
    }
  }
  return root;
}

function kids (node, name) {
  return node ? node.children.filter((child) => !name || child.name === name) : [];
}

function kid (node, name) {
  return node ? node.children.find((child) => child.name === name) || null : null;
}

function find (node, name) {
  if (!node) return null;
  for (const child of node.children) {
    if (child.name === name) return child;
    const deep = find(child, name);
    if (deep) return deep;
  }
  return null;
}

function findAll (node, name, out = []) {
  if (!node) return out;
  for (const child of node.children) {
    if (child.name === name) out.push(child);
    findAll(child, name, out);
  }
  return out;
}

function textOf (node, name) {
  const child = kid(node, name);
  return child ? child.text.trim() : '';
}

// ------------------------------------------------------------------ import

/**
 * Find a library clip from the strings an editor kept about a source.
 * @returns {function(...string): Object|null}
 */
function resolver (clipsById) {
  const byFilename = new Map();
  const ambiguous = new Set();
  for (const clip of Object.values(clipsById)) {
    const names = [clip.filename, clip.mediaName].filter(Boolean).map((name) => String(name).toLowerCase());
    for (const name of names) {
      if (byFilename.has(name) && byFilename.get(name) !== clip) ambiguous.add(name);
      byFilename.set(name, clip);
    }
  }
  return (...values) => {
    for (const raw of values) {
      if (!raw) continue;
      const value = String(raw).trim();
      if (clipsById[value]) return clipsById[value];
      const url = /\/services\/clips\/([A-Za-z0-9_-]{1,64})(?:\/|$)/.exec(value);
      if (url && clipsById[url[1]]) return clipsById[url[1]];
      let base = value.split(/[\\/]/).pop().split('?')[0];
      try { base = decodeURIComponent(base); } catch (_) {}
      const named = /^goon-(.+?)(?:\.[A-Za-z0-9]{1,5})?$/.exec(base);
      if (named && clipsById[named[1]]) return clipsById[named[1]];
      const bare = base.replace(/\.[A-Za-z0-9]{1,5}$/, '');
      if (clipsById[bare]) return clipsById[bare];
      const lower = base.toLowerCase();
      if (byFilename.has(lower) && !ambiguous.has(lower)) return byFilename.get(lower);
    }
    return null;
  };
}

/** Collects segments, clamped to each clip, and what had to be left out. */
function collector (clipsById, maxStillSeconds) {
  const picture = [];
  const overlays = [];
  const warnings = [];
  const missing = new Set();
  let short = 0;
  const clamp = (clip, inS, outS) => {
    const kind = mediaKind(clip);
    if (kind === 'image') {
      const length = Math.max(0.5, Math.min(maxStillSeconds, outS - inS));
      return { in: 0, out: round3(length) };
    }
    const duration = (Number(clip.durationMs) || 0) / 1000;
    const a = Math.max(0, Math.min(inS, duration));
    const b = Math.max(a, Math.min(outS, duration || outS));
    return { in: round3(a), out: round3(b) };
  };
  return {
    warnings,
    missing (label) {
      const name = String(label || 'a source').slice(0, 120);
      if (!missing.has(name)) warnings.push(`Skipped ${name}: it isn't a clip in the library.`);
      missing.add(name);
    },
    picture (clip, inS, outS, recS, extra = {}) {
      if (mediaKind(clip) === 'audio') return this.overlay(clip, inS, outS, recS, extra);
      const range = clamp(clip, inS, outS);
      if (range.out - range.in < 0.05) {
        short += 1;
        return;
      }
      // A screenshot has no sound to turn down.
      const sound = mediaKind(clip) === 'image' ? {} : extra;
      picture.push(Object.assign({ clipId: clip.id, in: range.in, out: range.out, audio: 'on', volume: 1, rec: recS }, sound));
    },
    overlay (clip, inS, outS, atS, extra = {}) {
      if (mediaKind(clip) !== 'audio') return;
      const range = clamp(clip, inS, outS);
      if (range.out - range.in < 0.05) {
        short += 1;
        return;
      }
      overlays.push(Object.assign({ clipId: clip.id, in: range.in, out: range.out, audio: 'on', volume: 1, at: round3(Math.max(0, atS)) }, extra));
    },
    segments () {
      if (short) warnings.push(`Left out ${short} cut${short === 1 ? '' : 's'} shorter than two frames, or outside ${short === 1 ? 'its' : 'their'} clip.`);
      const rows = picture.sort((a, b) => a.rec - b.rec).map((row) => {
        const out = { clipId: row.clipId, in: row.in, out: row.out, audio: row.audio === 'mute' ? 'mute' : 'on', volume: round3(Math.max(0, Math.min(4, row.volume))) };
        return out;
      });
      return rows.concat(overlays.sort((a, b) => a.at - b.at).map((row) => ({
        clipId: row.clipId, in: row.in, out: row.out, audio: row.audio === 'mute' ? 'mute' : 'on', volume: round3(Math.max(0, Math.min(4, row.volume))), at: row.at
      })));
    }
  };
}

function seconds (rt) {
  if (!rt || typeof rt !== 'object') return 0;
  const rate = Number(rt.rate) || 1;
  return (Number(rt.value) || 0) / rate;
}

function importOtio (text, clipsById, options) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (_) {
    throw fail(400, 'This OpenTimelineIO file is not valid JSON.');
  }
  const timeline = (function findTimeline (node) {
    if (!node || typeof node !== 'object') return null;
    if (String(node.OTIO_SCHEMA || '').startsWith('Timeline.')) return node;
    for (const child of node.children || []) {
      const found = findTimeline(child);
      if (found) return found;
    }
    return null;
  })(doc);
  if (!timeline || !timeline.tracks) throw fail(400, 'No timeline in this OpenTimelineIO file.');
  const resolve = resolver(clipsById);
  const out = collector(clipsById, options.maxStillSeconds);
  const lookup = (item) => {
    const meta = (item.metadata && item.metadata.goon_vc) || {};
    const refs = item.media_references || {};
    const ref = refs[item.active_media_reference_key || 'DEFAULT_MEDIA'] || item.media_reference || Object.values(refs)[0] || {};
    return { clip: resolve(meta.clip, ref.target_url, ref.name, item.name), meta, ref };
  };
  const walk = (track, each) => {
    let at = 0;
    for (const item of track.children || []) {
      const schema = String(item.OTIO_SCHEMA || '');
      if (schema.startsWith('Transition.')) continue;
      const range = item.source_range;
      const length = range ? seconds(range.duration) : 0;
      if (schema.startsWith('Clip.')) each(item, at, length);
      at += length;
    }
  };
  const tracks = (timeline.tracks.children || []).filter((track) => String(track.OTIO_SCHEMA || '').startsWith('Track.'));
  const video = tracks.filter((track) => track.kind === 'Video');
  const audio = tracks.filter((track) => track.kind === 'Audio');
  if (video.length > 1) out.warnings.push(`Only the first of ${video.length} video tracks was imported.`);
  // Picture audio: the matching clip on an audio track, enabled or not.
  const sound = new Map();
  for (const track of audio) {
    walk(track, (item, at) => {
      const { clip, meta } = lookup(item);
      if (!clip || mediaKind(clip) === 'audio') return;
      sound.set(`${clip.id}@${Math.round(at * 100)}`, { enabled: item.enabled !== false && track.enabled !== false, volume: meta.volume });
    });
  }
  if (video[0]) {
    let gaps = false;
    let at = 0;
    for (const item of video[0].children || []) {
      const schema = String(item.OTIO_SCHEMA || '');
      if (schema.startsWith('Transition.')) continue;
      const length = item.source_range ? seconds(item.source_range.duration) : 0;
      if (schema.startsWith('Gap.') && length > 0) gaps = true;
      if (schema.startsWith('Clip.') && item.enabled !== false) {
        const { clip, meta, ref } = lookup(item);
        if (!clip) out.missing(item.name || ref.name || ref.target_url);
        else {
          const offset = ref.available_range ? seconds(ref.available_range.start_time) : 0;
          const inS = seconds(item.source_range && item.source_range.start_time) - offset;
          const heard = sound.get(`${clip.id}@${Math.round(at * 100)}`);
          const audioOn = meta.audio ? meta.audio !== 'mute' : (heard ? heard.enabled : true);
          const volume = Number.isFinite(Number(meta.volume)) ? Number(meta.volume) : (heard && Number.isFinite(Number(heard.volume)) ? Number(heard.volume) : 1);
          out.picture(clip, inS, inS + length, at, { audio: audioOn ? 'on' : 'mute', volume });
        }
      }
      at += length;
    }
    if (gaps) out.warnings.push('Gaps in the picture were closed up: clips play back to back here.');
  }
  for (const track of audio) {
    walk(track, (item, at, length) => {
      const { clip, meta, ref } = lookup(item);
      if (!clip) {
        out.missing(item.name || ref.name || ref.target_url);
        return;
      }
      if (mediaKind(clip) !== 'audio') return;
      const offset = ref.available_range ? seconds(ref.available_range.start_time) : 0;
      const inS = seconds(item.source_range && item.source_range.start_time) - offset;
      out.overlay(clip, inS, inS + length, at, {
        audio: item.enabled === false || meta.audio === 'mute' ? 'mute' : 'on',
        volume: Number.isFinite(Number(meta.volume)) ? Number(meta.volume) : 1
      });
    });
  }
  return { name: timeline.name, segments: out.segments(), warnings: out.warnings };
}

function parseTimecode (value, fps) {
  const m = /^(\d{1,2})[:;.](\d{2})[:;.](\d{2})[:;.](\d{2,3})$/.exec(String(value).trim());
  if (!m) return null;
  return ((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * fps + Number(m[4])) / fps;
}

function importEdl (text, clipsById, options) {
  const fps = Math.max(1, Math.round(Number(options.fps) || 30));
  const resolve = resolver(clipsById);
  const out = collector(clipsById, options.maxStillSeconds);
  const events = [];
  let title = null;
  let current = null;
  let transitions = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const titled = /^TITLE:\s*(.*)$/i.exec(line);
    if (titled) {
      title = titled[1].trim();
      continue;
    }
    const event = /^(\d{1,6})\s+(\S+)\s+(\S+)\s+(C|D|W\d+|K\S*)\s+(?:(\d+)\s+)?(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s*$/i.exec(line);
    if (event) {
      const [, , reel, channel, transition, , srcIn, srcOut, recIn, recOut] = event;
      if (transition.toUpperCase() !== 'C') transitions = true;
      current = {
        reel,
        channel: channel.toUpperCase(),
        srcIn: parseTimecode(srcIn, fps),
        srcOut: parseTimecode(srcOut, fps),
        recIn: parseTimecode(recIn, fps),
        recOut: parseTimecode(recOut, fps),
        names: []
      };
      if ([current.srcIn, current.srcOut, current.recIn, current.recOut].some((value) => value === null)) {
        current = null;
        continue;
      }
      events.push(current);
      continue;
    }
    if (!current || line[0] !== '*') continue;
    const goon = /^\*\s*GOON CLIP:\s*(\S+)(?:\s+AUDIO:\s*(on|mute))?(?:\s+VOLUME:\s*([\d.]+))?/i.exec(line);
    if (goon) {
      current.goon = { clip: goon[1], audio: goon[2] ? goon[2].toLowerCase() : null, volume: goon[3] !== undefined ? Number(goon[3]) : null };
      continue;
    }
    const comment = /^\*\s*(?:FROM CLIP NAME|SOURCE FILE|TO CLIP NAME|CLIP NAME):\s*(.+)$/i.exec(line);
    if (comment && !/^\*\s*TO CLIP NAME/i.test(line)) current.names.push(comment[1].trim());
  }
  if (!events.length) throw fail(400, 'No edit events in this EDL.');
  if (transitions) out.warnings.push('Dissolves and wipes were imported as cuts.');
  const origin = Math.min(...events.map((event) => event.recIn));
  const audioOnly = new Set();
  for (const event of events) {
    event.clip = resolve(event.goon && event.goon.clip, ...event.names, event.reel);
    if (event.clip && !/V|B/.test(event.channel)) audioOnly.add(`${event.clip.id}@${Math.round(event.recIn * 100)}`);
  }
  for (const event of events) {
    const length = event.recOut - event.recIn;
    const srcOut = event.srcIn + length;
    if (!event.clip) {
      out.missing(event.names[0] || event.reel);
      continue;
    }
    const goon = event.goon || {};
    const volume = Number.isFinite(goon.volume) ? goon.volume : 1;
    if (/V|B/.test(event.channel)) {
      const heard = /B|A/.test(event.channel.replace('V', '')) || audioOnly.has(`${event.clip.id}@${Math.round(event.recIn * 100)}`);
      out.picture(event.clip, event.srcIn, srcOut, event.recIn - origin, { audio: goon.audio || (heard ? 'on' : 'mute'), volume });
    } else if (mediaKind(event.clip) === 'audio') {
      out.overlay(event.clip, event.srcIn, srcOut, event.recIn - origin, { audio: goon.audio || 'on', volume });
    }
  }
  return { name: title, segments: out.segments(), warnings: out.warnings };
}

function importXmeml (root, clipsById, options) {
  const sequence = find(root, 'sequence');
  if (!sequence) throw fail(400, 'No sequence in this Final Cut Pro XML.');
  const rate = kid(sequence, 'rate');
  const timebase = Number(textOf(rate, 'timebase')) || 30;
  const fps = textOf(rate, 'ntsc').toUpperCase() === 'TRUE' ? timebase * 1000 / 1001 : timebase;
  const resolve = resolver(clipsById);
  const out = collector(clipsById, options.maxStillSeconds);
  const files = new Map();
  for (const file of findAll(sequence, 'file')) {
    const id = file.attrs.id;
    if (id && (kid(file, 'pathurl') || kid(file, 'name')) && !files.has(id)) files.set(id, { name: textOf(file, 'name'), pathurl: textOf(file, 'pathurl') });
  }
  const media = kid(sequence, 'media');
  const sourceOf = (item) => {
    const file = kid(item, 'file');
    const def = file ? (files.get(file.attrs.id) || { name: textOf(file, 'name'), pathurl: textOf(file, 'pathurl') }) : {};
    return { clip: resolve(def.pathurl, def.name, textOf(item, 'name')), label: def.name || textOf(item, 'name') || def.pathurl };
  };
  const level = (item) => {
    for (const parameter of findAll(item, 'parameter')) {
      if (textOf(parameter, 'parameterid') === 'level') {
        const value = Number(textOf(parameter, 'value'));
        if (Number.isFinite(value)) return value;
      }
    }
    return 1;
  };
  const items = (track) => {
    let previousEnd = 0;
    return kids(track, 'clipitem').map((item) => {
      let start = Number(textOf(item, 'start'));
      let end = Number(textOf(item, 'end'));
      const inF = Number(textOf(item, 'in'));
      const outF = Number(textOf(item, 'out'));
      if (start < 0) start = previousEnd;
      if (end < 0) end = start + (outF - inF);
      previousEnd = end;
      return { item, start, end, inF, outF, enabled: textOf(item, 'enabled').toUpperCase() !== 'FALSE' };
    });
  };
  const videoTracks = kids(kid(media, 'video'), 'track');
  const audioTracks = kids(kid(media, 'audio'), 'track');
  if (videoTracks.length > 1) out.warnings.push(`Only the first of ${videoTracks.length} video tracks was imported.`);
  const sound = new Map();
  for (const track of audioTracks) {
    for (const row of items(track)) {
      const { clip } = sourceOf(row.item);
      if (clip && mediaKind(clip) !== 'audio') sound.set(`${clip.id}@${row.start}`, { enabled: row.enabled, volume: level(row.item) });
    }
  }
  if (findAll(sequence, 'transitionitem').length) out.warnings.push('Transitions were imported as cuts.');
  for (const row of items(videoTracks[0])) {
    if (!row.enabled) continue;
    const { clip, label } = sourceOf(row.item);
    if (!clip) {
      out.missing(label);
      continue;
    }
    const heard = sound.get(`${clip.id}@${row.start}`);
    out.picture(clip, row.inF / fps, (row.inF + (row.end - row.start)) / fps, row.start / fps, {
      audio: heard && !heard.enabled ? 'mute' : 'on',
      volume: heard ? heard.volume : 1
    });
  }
  for (const track of audioTracks) {
    for (const row of items(track)) {
      const { clip, label } = sourceOf(row.item);
      if (!clip) {
        out.missing(label);
        continue;
      }
      if (mediaKind(clip) !== 'audio') continue;
      out.overlay(clip, row.inF / fps, (row.inF + (row.end - row.start)) / fps, row.start / fps, {
        audio: row.enabled ? 'on' : 'mute',
        volume: level(row.item)
      });
    }
  }
  return { name: textOf(sequence, 'name') || null, segments: out.segments(), warnings: out.warnings };
}

function fcpSeconds (value) {
  const m = /^(-?\d+)(?:\/(\d+))?s$/.exec(String(value || '0s').trim());
  if (!m) return 0;
  return Number(m[1]) / (m[2] ? Number(m[2]) : 1);
}

function importFcpxml (root, clipsById, options) {
  const resolve = resolver(clipsById);
  const out = collector(clipsById, options.maxStillSeconds);
  const assets = new Map();
  for (const asset of findAll(root, 'asset')) {
    const rep = kid(asset, 'media-rep');
    assets.set(asset.attrs.id, { name: asset.attrs.name, src: (rep && rep.attrs.src) || asset.attrs.src || '', uid: asset.attrs.uid || '' });
  }
  const project = find(root, 'project');
  const spine = find(project || root, 'spine');
  if (!spine) throw fail(400, 'No timeline in this FCPXML.');
  const sourceOf = (node) => {
    let ref = node.attrs.ref;
    if (!ref) {
      const inner = findAll(node, 'asset-clip').concat(findAll(node, 'video'), findAll(node, 'audio')).find((child) => child.attrs.ref);
      ref = inner && inner.attrs.ref;
    }
    const asset = assets.get(ref) || {};
    const uid = /^goon-(.+)$/.exec(asset.uid || '');
    return { clip: resolve(uid && uid[1], asset.src, asset.name, node.attrs.name), label: asset.name || node.attrs.name || asset.src };
  };
  const volume = (node) => {
    const adjust = kid(node, 'adjust-volume');
    if (!adjust) return { audio: 'on', volume: 1 };
    const db = parseFloat(adjust.attrs.amount);
    if (!Number.isFinite(db)) return { audio: 'on', volume: 1 };
    if (db <= -90) return { audio: 'mute', volume: 1 };
    return { audio: 'on', volume: Math.pow(10, db / 20) };
  };
  const PICTURE = new Set(['asset-clip', 'video', 'clip', 'ref-clip', 'sync-clip', 'mc-clip']);
  let transitions = false;
  for (const node of spine.children) {
    if (node.name === 'transition') {
      transitions = true;
      continue;
    }
    const offset = fcpSeconds(node.attrs.offset);
    const start = fcpSeconds(node.attrs.start);
    const duration = fcpSeconds(node.attrs.duration);
    if (PICTURE.has(node.name) && node.attrs.enabled !== '0') {
      const { clip, label } = sourceOf(node);
      if (!clip) out.missing(label);
      else out.picture(clip, start, start + duration, offset, volume(node));
    }
    for (const child of node.children) {
      if (!child.attrs.lane || !(PICTURE.has(child.name) || child.name === 'audio')) continue;
      const { clip, label } = sourceOf(child);
      if (!clip) {
        out.missing(label);
        continue;
      }
      if (mediaKind(clip) !== 'audio') continue;
      const childStart = fcpSeconds(child.attrs.start);
      const at = offset + (fcpSeconds(child.attrs.offset) - start);
      out.overlay(clip, childStart, childStart + fcpSeconds(child.attrs.duration), at, Object.assign(volume(child), child.attrs.enabled === '0' ? { audio: 'mute' } : {}));
    }
  }
  if (transitions) out.warnings.push('Transitions were imported as cuts.');
  return { name: (project && project.attrs.name) || null, segments: out.segments(), warnings: out.warnings };
}

/**
 * Which format a file is, from its contents first and its name second.
 * @param {string} text
 * @param {string} [filename]
 * @returns {string|null}
 */
function detectFormat (text, filename) {
  const head = String(text || '').slice(0, 4096).replace(/^﻿/, '').trimStart();
  if (head[0] === '{' && /"OTIO_SCHEMA"/.test(head)) return 'otio';
  if (/<fcpxml[\s>]/.test(head)) return 'fcpxml';
  if (/<xmeml[\s>]/.test(head)) return 'xmeml';
  if (/^TITLE:|^FCM:|^\d{3,6}\s+\S+\s+\S+\s+C\s/m.test(head)) return 'edl';
  const ext = String(filename || '').toLowerCase().split('.').pop();
  if (ext === 'otio') return 'otio';
  if (ext === 'fcpxml' || ext === 'fcpxmld') return 'fcpxml';
  if (ext === 'edl') return 'edl';
  if (ext === 'xml') return 'xmeml';
  return null;
}

/**
 * Read a timeline file into project segments.
 * @param {string} text
 * @param {Object<string, Object>} clipsById playable public clips (with `mediaName`)
 * @param {Object} [options] `{ filename, format, fps (EDL only), maxStillSeconds }`
 * @returns {{ format: string, name: string|null, segments: Array<Object>, warnings: string[] }}
 */
function importProject (text, clipsById, options = {}) {
  const source = String(text || '').replace(/^﻿/, '');
  if (!source.trim()) throw fail(400, 'The file is empty.');
  if (Buffer.byteLength(source) > MAX_IMPORT_BYTES) throw fail(413, 'Timeline files can be at most 2 MB.');
  const format = options.format && FORMATS[options.format] ? options.format : detectFormat(source, options.filename);
  if (!format) throw fail(400, `Import ${Object.values(FORMATS).map((spec) => spec.label).join(', ')} files.`);
  const settings = Object.assign({ maxStillSeconds: 60 }, options);
  let result;
  if (format === 'otio') result = importOtio(source, clipsById, settings);
  else if (format === 'edl') result = importEdl(source, clipsById, settings);
  else {
    const root = parseXml(source);
    result = format === 'fcpxml' ? importFcpxml(root, clipsById, settings) : importXmeml(root, clipsById, settings);
  }
  if (!result.segments.length) {
    throw fail(400, result.warnings.length
      ? `Nothing in this file matched a clip in the library. ${result.warnings.slice(0, 3).join(' ')}`
      : 'This timeline has no clips.');
  }
  return Object.assign({ format }, result);
}

module.exports = {
  FORMATS,
  MAX_IMPORT_BYTES,
  exportProject,
  importProject,
  detectFormat,
  parseXml,
  timecode
};
