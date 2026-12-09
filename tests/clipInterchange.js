'use strict';

const assert = require('assert');
const { FORMATS, exportProject, importProject, detectFormat, parseXml, timecode } = require('../functions/clipInterchange');

const CLIPS = {
  'a1-x': { id: 'a1-x', media: 'video', durationMs: 20000, hasAudio: true, filename: 'Clip 1.mp4', mediaName: 'goon-a1-x.mp4', mediaUrl: 'https://goon.vc/services/clips/a1-x/media', width: 1920, height: 1080 },
  b2: { id: 'b2', media: 'image', durationMs: 5000, filename: 'shot.png', mediaName: 'goon-b2.png', mediaUrl: 'https://goon.vc/services/clips/b2/media' },
  v3: { id: 'v3', media: 'audio', durationMs: 60000, mediaName: 'goon-v3.m4a', mediaUrl: 'https://goon.vc/services/clips/v3/media' }
};

const PROJECT = {
  id: 'p1',
  name: 'Test & Film',
  revision: 2,
  segments: [
    { clipId: 'a1-x', in: 1.5, out: 6, audio: 'mute', volume: 1 },
    { clipId: 'b2', in: 0, out: 3, audio: 'on', volume: 1 },
    { clipId: 'a1-x', in: 10, out: 12.4, audio: 'on', volume: 0.5 },
    { clipId: 'v3', in: 2, out: 8, audio: 'on', volume: 1.5, at: 1 },
    { clipId: 'v3', in: 20, out: 25, audio: 'on', volume: 1, at: 3 },
    { clipId: 'v3', in: 30, out: 32, audio: 'on', volume: 1, at: 11 }
  ]
};

describe('clip timeline interchange', function () {
  it('round-trips a project through every format', function () {
    for (const format of Object.keys(FORMATS)) {
      const file = exportProject(format, PROJECT, CLIPS, { fps: 30 });
      assert.strictEqual(file.filename, `Test-Film-r2.${FORMATS[format].ext}`);
      assert.strictEqual(detectFormat(file.body), format);
      const back = importProject(file.body, CLIPS, { filename: file.filename });
      assert.strictEqual(back.format, format);
      assert.strictEqual(back.name, 'Test & Film', format);
      assert.deepStrictEqual(back.segments, PROJECT.segments, format);
      assert.deepStrictEqual(back.warnings, [], format);
    }
  });

  it('writes valid structures each editor expects', function () {
    const otio = JSON.parse(exportProject('otio', PROJECT, CLIPS).body);
    assert.strictEqual(otio.OTIO_SCHEMA, 'Timeline.1');
    assert.deepStrictEqual(otio.tracks.children.map((track) => [track.name, track.kind]), [['V1', 'Video'], ['A1', 'Audio'], ['Voice 1', 'Audio'], ['Voice 2', 'Audio']], 'overlapping voice gets a second lane');
    assert.strictEqual(otio.tracks.children[1].children[0].enabled, false, 'muted picture audio');
    const edl = exportProject('edl', PROJECT, CLIPS).body;
    assert.ok(edl.startsWith('TITLE: Test & Film\r\nFCM: NON-DROP FRAME\r\n'));
    assert.ok(edl.includes('003  AX       B     C        00:00:10:00 00:00:12:12 00:00:07:15 00:00:09:27'));
    const xmeml = parseXml(exportProject('xmeml', PROJECT, CLIPS).body);
    const sequence = xmeml.children.find((node) => node.name === 'xmeml').children[0];
    assert.strictEqual(sequence.name, 'sequence');
    const fcpxml = parseXml(exportProject('fcpxml', PROJECT, CLIPS).body);
    const root = fcpxml.children.find((node) => node.name === 'fcpxml');
    assert.strictEqual(root.attrs.version, '1.10');
    assert.ok(exportProject('fcpxml', PROJECT, CLIPS).body.includes('<adjust-volume amount="-6.021dB"/>'));
    assert.throws(() => exportProject('aaf', PROJECT, CLIPS), /Export as/);
  });

  it('reads OpenTimelineIO from another editor by media name, with timecode-based sources', function () {
    const rt = (value, rate = 24) => ({ OTIO_SCHEMA: 'RationalTime.1', rate, value });
    const range = (start, duration) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: rt(start), duration: rt(duration) });
    const clip = (name, start, duration, url, enabled = true) => ({
      OTIO_SCHEMA: 'Clip.1',
      name,
      enabled,
      source_range: range(start, duration),
      media_reference: { OTIO_SCHEMA: 'ExternalReference.1', target_url: url, available_range: range(86400, 480) }
    });
    const doc = {
      OTIO_SCHEMA: 'SerializableCollection.1',
      children: [{
        OTIO_SCHEMA: 'Timeline.1',
        name: 'Resolve cut',
        tracks: {
          OTIO_SCHEMA: 'Stack.1',
          children: [
            { OTIO_SCHEMA: 'Track.1', kind: 'Video', children: [clip('A', 86400 + 24, 48, 'file:///Volumes/Media/goon-a1-x.mp4'), { OTIO_SCHEMA: 'Gap.1', source_range: range(0, 12) }, clip('Unknown', 86400, 24, 'file:///x/elsewhere.mov')] },
            { OTIO_SCHEMA: 'Track.1', kind: 'Audio', children: [clip('A', 86400 + 24, 48, 'file:///Volumes/Media/goon-a1-x.mp4', false), clip('Voice', 86400, 24, 'file:///Volumes/Media/goon-v3.m4a')] }
          ]
        }
      }]
    };
    const back = importProject(JSON.stringify(doc), CLIPS, { filename: 'cut.otio' });
    assert.strictEqual(back.name, 'Resolve cut');
    assert.deepStrictEqual(back.segments, [
      { clipId: 'a1-x', in: 1, out: 3, audio: 'mute', volume: 1 },
      { clipId: 'v3', in: 0, out: 1, audio: 'on', volume: 1, at: 2 }
    ]);
    assert.ok(back.warnings.some((warning) => /Skipped elsewhere\.mov|Skipped Unknown/.test(warning)));
    assert.ok(back.warnings.some((warning) => /Gaps/.test(warning)));
  });

  it('reads Final Cut Pro 7 XML from Premiere, with disabled audio and levels', function () {
    const file = (id, name) => `<file id="${id}"><name>${name}</name><pathurl>file://localhost/Users/me/Media/${encodeURIComponent(name)}</pathurl></file>`;
    const doc = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4"><sequence id="s"><name>Premiere &amp; me</name><rate><timebase>30</timebase><ntsc>FALSE</ntsc></rate>
<media><video><track>
  <clipitem id="c1"><name>x</name><start>0</start><end>60</end><in>30</in><out>90</out>${file('f1', 'goon-a1-x.mp4')}</clipitem>
  <transitionitem><start>55</start><end>65</end></transitionitem>
  <clipitem id="c2"><name>x</name><start>60</start><end>90</end><in>0</in><out>30</out>${file('f2', 'Clip 1.mp4')}</clipitem>
  <clipitem id="c3"><name>lost</name><start>90</start><end>120</end><in>0</in><out>30</out>${file('f3', 'lost.mov')}</clipitem>
</track></video><audio><track>
  <clipitem id="a1"><enabled>FALSE</enabled><start>0</start><end>60</end><in>30</in><out>90</out><file id="f1"/></clipitem>
  <clipitem id="a2"><start>60</start><end>90</end><in>0</in><out>30</out><file id="f2"/><filter><effect><parameter><parameterid>level</parameterid><value>0.5</value></parameter></effect></filter></clipitem>
</track><track>
  <clipitem id="o1"><start>15</start><end>45</end><in>300</in><out>330</out>${file('f4', 'goon-v3.m4a')}</clipitem>
</track></audio></media></sequence></xmeml>`;
    const back = importProject(doc, CLIPS, { filename: 'premiere.xml' });
    assert.strictEqual(back.format, 'xmeml');
    assert.strictEqual(back.name, 'Premiere & me');
    assert.deepStrictEqual(back.segments, [
      { clipId: 'a1-x', in: 1, out: 3, audio: 'mute', volume: 1 },
      { clipId: 'a1-x', in: 0, out: 1, audio: 'on', volume: 0.5 },
      { clipId: 'v3', in: 10, out: 11, audio: 'on', volume: 1, at: 0.5 }
    ]);
    assert.ok(back.warnings.some((warning) => /Skipped lost\.mov/.test(warning)));
    assert.ok(back.warnings.some((warning) => /Transitions/.test(warning)));
  });

  it('reads FCPXML from Final Cut Pro, with connected voice and volume', function () {
    const doc = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.11"><resources>
  <format id="r1" frameDuration="100/3000s"/>
  <asset id="r2" name="Clip one"><media-rep kind="original-media" src="file:///Users/me/goon-a1-x.mp4"/></asset>
  <asset id="r3" name="Voice"><media-rep kind="original-media" src="file:///Users/me/goon-v3.m4a"/></asset>
  <asset id="r4" name="Shot" src="file:///Users/me/shot.png"/>
</resources><library><event><project name="FCP cut"><sequence><spine>
  <asset-clip ref="r2" offset="0s" start="2s" duration="3s"><adjust-volume amount="-6dB"/>
    <asset-clip ref="r3" lane="-1" offset="3s" start="10s" duration="2s"/>
  </asset-clip>
  <transition offset="2900/1000s" duration="1/5s"/>
  <video ref="r4" offset="3s" start="0s" duration="4s"/>
</spine></sequence></project></event></library></fcpxml>`;
    const back = importProject(doc, CLIPS, {});
    assert.strictEqual(back.format, 'fcpxml');
    assert.strictEqual(back.name, 'FCP cut');
    assert.deepStrictEqual(back.segments, [
      { clipId: 'a1-x', in: 2, out: 5, audio: 'on', volume: 0.501 },
      { clipId: 'b2', in: 0, out: 4, audio: 'on', volume: 1 },
      { clipId: 'v3', in: 10, out: 12, audio: 'on', volume: 1, at: 1 }
    ], 'connected voice sits at the parent offset plus its own offset past the parent start');
  });

  it('reads a plain EDL, dissolves as cuts, and drop-frame timecode', function () {
    const doc = [
      'TITLE: Avid',
      'FCM: DROP FRAME',
      '001  GOONA1X  AA/V  C        00:00:01;00 00:00:02;00 01:00:00;00 01:00:01;00',
      '002  AX       V     D    010 00:00:00:00 00:00:02:00 01:00:01:00 01:00:03:00',
      '* FROM CLIP NAME: shot.png',
      '003  AX       A2    C        00:00:05:00 00:00:06:00 01:00:00:15 01:00:01:15',
      '* SOURCE FILE: C:\\Media\\goon-v3.m4a',
      '004  AX       V     C        00:00:00:00 00:00:01:00 01:00:03:00 01:00:04:00',
      '* FROM CLIP NAME: goon-a1-x.mp4',
      '005  AX       A     C        00:00:00:00 00:00:01:00 01:00:03:00 01:00:04:00',
      '* FROM CLIP NAME: goon-a1-x.mp4'
    ].join('\n');
    const back = importProject(doc, CLIPS, { filename: 'avid.edl' });
    assert.deepStrictEqual(back.segments, [
      { clipId: 'b2', in: 0, out: 2, audio: 'on', volume: 1 },
      { clipId: 'a1-x', in: 0, out: 1, audio: 'on', volume: 1 },
      { clipId: 'v3', in: 5, out: 6, audio: 'on', volume: 1, at: 0.5 }
    ], 'the first event has no name to match; a separate A event keeps the picture audio on');
    assert.ok(back.warnings.some((warning) => /Skipped GOONA1X/.test(warning)));
    assert.ok(back.warnings.some((warning) => /Dissolves/.test(warning)));
  });

  it('refuses what it cannot read', function () {
    assert.throws(() => importProject('', CLIPS), /empty/);
    assert.throws(() => importProject('hello', CLIPS, { filename: 'notes.txt' }), /Import/);
    assert.throws(() => importProject('{"OTIO_SCHEMA": "Timeline.1"', CLIPS), /not valid JSON/);
    assert.throws(() => importProject('TITLE: x\n001  AX  V  C  00:00:00:00 00:00:01:00 00:00:00:00 00:00:01:00\n* FROM CLIP NAME: nope.mp4', CLIPS), /Nothing in this file matched/);
    assert.throws(() => importProject('x'.repeat(2 * 1024 * 1024 + 1), CLIPS, { format: 'edl' }), /at most 2 MB/);
  });

  it('parses the XML it needs', function () {
    const root = parseXml('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "y">]><!-- c --><a k=\'v &amp; w\'><b>one &lt;two&gt; &#65;&#x42;</b><c/><![CDATA[<raw>]]></a>');
    const a = root.children[0];
    assert.strictEqual(a.attrs.k, 'v & w');
    assert.strictEqual(a.children[0].text, 'one <two> AB');
    assert.strictEqual(a.children[1].name, 'c');
    assert.strictEqual(a.text, '<raw>');
    assert.strictEqual(timecode(3725 * 30 + 7, 30), '01:02:05:07');
  });
});
