'use strict';

const assert = require('assert');
const http = require('http');
const {
  HUB_API_PREFIXES,
  isHubApiPath,
  shouldProxyHubApi,
  normalizeHubOrigin,
  isMailboxSafeOrigin
} = require('../functions/hubApiProxy');
const GoonVC = require('../services/goon.vc');
const { documentPolicy } = require('../functions/contentPolicy');

describe('goon.vc', function () {
  describe('Hub API zipper', function () {
    it('allowlists Hub API prefixes only', function () {
      assert.ok(!isHubApiPath('/sessions'), 'the login page is goon.vc\'s own');
      assert.ok(!isHubApiPath('/sessions/abc'));
      assert.ok(isHubApiPath('/delegations/abc/frames'));
      assert.ok(isHubApiPath('/services/rpc'));
      assert.ok(isHubApiPath('/services/delegation/mailbox'));
      assert.ok(!isHubApiPath('/services/delegation'), 'the loopback delegate is never proxied');
      assert.ok(!isHubApiPath('/device-links'));
      assert.ok(!isHubApiPath('/identity/cross-sign'));
      assert.ok(!isHubApiPath('/identity/cluster'));
      assert.ok(!isHubApiPath('/services/star-citizen'));
      assert.ok(!isHubApiPath('/services/bitcoin'));
      assert.ok(!isHubApiPath('/'));
      assert.ok(!isHubApiPath('/organizations'));
      assert.ok(!HUB_API_PREFIXES.includes('/sessions'));
    });

    it('never proxies /sessions; proxies linked-signer rendezvous frames', function () {
      for (const method of ['GET', 'POST']) {
        assert.strictEqual(shouldProxyHubApi({ method, url: '/sessions', headers: { accept: 'application/json' } }), false);
        assert.strictEqual(shouldProxyHubApi({ method, url: '/sessions/deadbeef', headers: { accept: 'application/json' } }), false);
      }
      assert.strictEqual(shouldProxyHubApi({
        method: 'GET',
        url: '/delegations/deadbeef',
        headers: { accept: 'application/json' }
      }), true);
    });

    it('normalizes Hub origins', function () {
      assert.strictEqual(normalizeHubOrigin('https://hub.fabric.pub/'), 'https://hub.fabric.pub');
      assert.strictEqual(normalizeHubOrigin('not-a-url'), null);
    });

    it('reads Hub mailboxes only over HTTPS or loopback HTTP', function () {
      assert.strictEqual(isMailboxSafeOrigin('https://hub.fabric.pub'), true);
      assert.strictEqual(isMailboxSafeOrigin('http://127.0.0.1:8080'), true);
      assert.strictEqual(isMailboxSafeOrigin('http://localhost:8080'), true);
      assert.strictEqual(isMailboxSafeOrigin('http://hub.fabric.pub'), false);
    });

    it('proxies allowlisted POSTs through the middleware', async function () {
      const { createHubApiMiddleware } = require('../functions/hubApiProxy');
      const stub = http.createServer((req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Set-Cookie', 'goon.member=planted; Path=/');
        res.setHeader('Content-Security-Policy', 'frame-ancestors *');
        res.setHeader('X-Frame-Options', 'ALLOWALL');
        res.end(JSON.stringify({ ok: true, echoed: req.url, cookie: req.headers.cookie || null }));
      });
      await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve));
      const stubPort = stub.address().port;
      const mw = createHubApiMiddleware(`http://127.0.0.1:${stubPort}`);
      const edge = http.createServer((req, res) => {
        mw(req, res, () => {
          res.statusCode = 404;
          res.end('not proxied');
        });
      });
      await new Promise((resolve) => edge.listen(0, '127.0.0.1', resolve));
      const edgePort = edge.address().port;
      try {
        const body = await new Promise((resolve, reject) => {
          const req = http.request({
            hostname: '127.0.0.1',
            port: edgePort,
            path: '/services/rpc',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: 'goon.member=secret' }
          }, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve({ status: res.statusCode, setCookie: res.headers['set-cookie'], headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
          });
          req.on('error', reject);
          req.end(JSON.stringify({ origin: 'http://127.0.0.1' }));
        });
        assert.strictEqual(body.status, 200);
        assert.strictEqual(JSON.parse(body.body).ok, true);
        assert.strictEqual(JSON.parse(body.body).cookie, null, 'the member session never reaches the Hub');
        assert.strictEqual(body.setCookie, undefined, 'a Hub cannot set a goon.vc cookie');
        assert.strictEqual(body.headers['content-security-policy'], "default-src 'none'; frame-ancestors 'none'; sandbox", 'a Hub cannot set this origin\'s content or framing policy');
        assert.strictEqual(body.headers['x-frame-options'], undefined);
        assert.strictEqual(body.headers['x-content-type-options'], 'nosniff');
        const skipped = await new Promise((resolve, reject) => {
          http.get({
            hostname: '127.0.0.1',
            port: edgePort,
            path: '/organizations',
            headers: { Accept: 'text/html' }
          }, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
          }).on('error', reject);
        });
        assert.strictEqual(skipped.body, 'not proxied');
      } finally {
        await new Promise((resolve) => edge.close(resolve));
        await new Promise((resolve) => stub.close(resolve));
      }
    });

    it('falls over to the next Hub only when one cannot be reached, then stays there', async function () {
      const { createHubApiMiddleware, createHubList } = require('../functions/hubApiProxy');
      const free = await new Promise((resolve) => {
        const probe = require('net').createServer().listen(0, '127.0.0.1', () => {
          const { port } = probe.address();
          probe.close(() => resolve(port));
        });
      });
      const seen = [];
      const stub = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          seen.push(body);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true }));
        });
      });
      await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve));
      const hubs = createHubList([`http://127.0.0.1:${free}`, `http://127.0.0.1:${stub.address().port}`]);
      const mw = createHubApiMiddleware(hubs);
      const edge = http.createServer((req, res) => mw(req, res, () => res.end('not proxied')));
      await new Promise((resolve) => edge.listen(0, '127.0.0.1', resolve));
      const post = (payload) => new Promise((resolve, reject) => {
        const req = http.request({
          hostname: '127.0.0.1',
          port: edge.address().port,
          path: '/services/rpc',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' }
        }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        });
        req.on('error', reject);
        req.end(payload);
      });
      try {
        assert.strictEqual(await post('{"n":1}'), 200);
        assert.deepStrictEqual(seen, ['{"n":1}'], 'the body reaches the second Hub intact');
        assert.strictEqual(hubs.order()[0], `http://127.0.0.1:${stub.address().port}`, 'sticks to the Hub that answered');
        assert.strictEqual(await post('{"n":2}'), 200);
        await new Promise((resolve) => stub.close(resolve));
        assert.strictEqual(await post('{"n":3}'), 502, 'no Hub reachable');
      } finally {
        await new Promise((resolve) => edge.close(resolve));
        if (stub.listening) await new Promise((resolve) => stub.close(resolve));
      }
    });

    it('lists hub.goon.vc after the Hub, but never behind a loopback Hub', function () {
      const { DEFAULT_HUB_SEEDS } = require('../services/goon.vc');
      assert.deepStrictEqual(DEFAULT_HUB_SEEDS, ['https://hub.goon.vc']);
      const site = new GoonVC({ listen: false, hub: { origin: 'https://hub.fabric.pub', seeds: DEFAULT_HUB_SEEDS } });
      assert.deepStrictEqual(site._hubOrigins(), ['https://hub.fabric.pub', 'https://hub.goon.vc']);
      const local = new GoonVC({ listen: false, hub: { origin: 'http://127.0.0.1:8080', seeds: DEFAULT_HUB_SEEDS } });
      assert.deepStrictEqual(local._hubOrigins(), ['http://127.0.0.1:8080']);
      const errors = [];
      const odd = new GoonVC({ listen: false, hub: { origin: 'https://hub.fabric.pub', seeds: ['https://evil.example'] } });
      odd.on('error', (...parts) => errors.push(parts.join(' ')));
      assert.deepStrictEqual(odd._hubOrigins(), ['https://hub.fabric.pub']);
      assert.ok(/evil\.example/.test(errors[0]), 'reports the skipped seed');
    });
  });

  describe('GoonVC', function () {
    this.timeout(20000);

    it('constructs without a Hub contract or Star Citizen relay', function () {
      const goon = new GoonVC({ listen: false });
      assert.ok(goon);
      assert.strictEqual(goon.contract, undefined);
      assert.strictEqual(goon.starcitizen, undefined);
    });

    it('refuses to start when a store cannot be opened', async function () {
      const fs = require('fs');
      const os = require('os');
      const path = require('path');
      const Store = require('@fabric/core/types/store');
      const startStore = require('../functions/startStore');
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-locked-'));
      const holder = await startStore(new Store({ name: 'holder', path: path.join(root, 'events'), persistent: true, verbosity: 0 }));
      const goon = new GoonVC({
        listen: false,
        storePath: path.join(root, 'site'),
        members: { path: path.join(root, 'members') },
        hangar: { path: path.join(root, 'hangar') },
        events: { path: path.join(root, 'events'), resolveToken: () => ({ token: null, source: null }) },
        operations: { path: path.join(root, 'operations'), gateway: false }
      });
      try {
        await assert.rejects(goon.start(), /Could not open database at .*events: it is locked by another process/);
        const members = await startStore(new Store({ name: 'members', path: path.join(root, 'members'), persistent: true, verbosity: 0 }));
        await members.stop();
      } finally {
        await holder.stop();
        fs.rmSync(root, { recursive: true, force: true });
      }
    });
  });
});

describe('goon.vc HTTP', function () {
  this.timeout(30000);

  const fs = require('fs');
  const net = require('net');
  const os = require('os');
  const path = require('path');

  let hubServer;
  let hubPort;
  let site;
  let sitePort;

  function freePort () {
    return new Promise((resolve, reject) => {
      const s = net.createServer();
      s.listen(0, '127.0.0.1', () => {
        const port = s.address().port;
        s.close((err) => (err ? reject(err) : resolve(port)));
      });
      s.on('error', reject);
    });
  }

  before(async function () {
    hubServer = http.createServer((req, res) => {
      const url = req.url || '/';
      if (req.method === 'POST' && url === '/sessions') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, sessionId: 'stub', hub: 'stub' }));
        return;
      }
      if (req.method === 'POST' && url === '/services/rpc') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ jsonrpc: '2.0', result: { pong: true }, id: 1 }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'stub not found', path: url }));
    });
    await new Promise((resolve) => hubServer.listen(0, '127.0.0.1', resolve));
    hubPort = hubServer.address().port;
    sitePort = await freePort();

    site = new GoonVC({
      hub: { origin: `http://127.0.0.1:${hubPort}` },
      http: {
        port: sitePort,
        interface: '127.0.0.1',
        hostname: '127.0.0.1'
      },
      storePath: path.join(os.tmpdir(), `goonvc-test-${process.pid}`),
      members: { path: path.join(os.tmpdir(), `goonvc-members-test-${process.pid}`), resolveClientSecret: () => ({ clientSecret: null, source: null }) },
      events: {
        path: path.join(os.tmpdir(), `goonvc-events-test-${process.pid}`),
        resolveToken: () => ({ token: null, source: null })
      },
      operations: {
        path: path.join(os.tmpdir(), `goonvc-operations-test-${process.pid}`),
        gateway: false
      },
      community: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-community-test-')) },
      presence: {
        path: path.join(os.tmpdir(), `goonvc-presence-test-${process.pid}`),
        tickMs: 0,
        gateway: false
      },
      tournaments: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-tournaments-test-')), password: 'test-password' },
      leagues: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-leagues-test-')) },
      leaderboard: {
        path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-leaderboard-test-')),
        refreshOnStart: false,
        resolveToken: () => ({ token: 'test-token', source: 'test' }),
        fetch: async (url) => {
          const body = /\/pins$/.test(url)
            ? [{ id: '9', content: '# LEADERBOARD\n### CURRENT CHAMPION: 1. <@111>\n2. @latecomer', mentions: [{ id: '111', username: 'ace', global_name: 'Ace' }] }]
            : /\/members\/111$/.test(url) ? { nick: '[G00N] Ace', user: { id: '111', username: 'ace' } } : { message: 'Unknown' };
          return { status: /\/pins$|\/members\/111$/.test(url) ? 200 : 404, headers: { get: () => null }, text: async () => JSON.stringify(body) };
        }
      },
      activity: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-activity-test-')), sync: false },
      checkins: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-checkins-test-')) },
      welcome: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-welcome-test-')) },
      hangars: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-hangars-test-')) },
      hangar: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-hangar-test-')) },
      clips: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-clips-test-')), poll: false },
      fabric: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-fabric-test-')) },
      alliance: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-alliance-test-')) },
      market: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-market-test-')), sync: false, rateUrl: null },
      schedule: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-schedule-test-')), tick: false },
      bounties: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-bounties-test-')) },
      qualifications: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-qualifications-test-')) },
      listen: true
    });
    await site.start();
    sitePort = site.http.settings.port;
  });

  after(async function () {
    if (site) await site.stop();
    if (hubServer) await new Promise((resolve) => hubServer.close(resolve));
  });

  it('keeps every store out of ./stores, so npm test never writes to a live install', function () {
    const live = path.resolve('stores');
    const inside = [];
    for (const [name, service] of Object.entries(site)) {
      const where = service && service.settings && typeof service.settings.path === 'string' ? service.settings.path : null;
      if (where && (path.resolve(where) + path.sep).startsWith(live + path.sep)) inside.push(`${name}: ${where}`);
    }
    assert.deepStrictEqual(inside, []);
  });

  function fetchJson (pathname, opts = {}) {
    return new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: sitePort,
        path: pathname,
        method: opts.method || 'GET',
        headers: Object.assign({ Accept: 'application/json' }, opts.headers || {})
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(body); } catch (_) { json = body; }
          resolve({ status: res.statusCode, headers: res.headers, json, body });
        });
      });
      req.on('error', reject);
      if (opts.body) req.write(opts.body);
      req.end();
    });
  }

  // A signed-in session for a Discord account, as cookie + Origin headers.
  async function signedIn (discordId) {
    const member = await site.members.memberFor(`discord:${discordId}`, { create: true, via: 'discord', profile: { username: `pilot${discordId.slice(-4)}` } });
    const token = await site.members._createSession(member.id, 'discord');
    return { Cookie: `${site.members.settings.cookieName}=${encodeURIComponent(token)}`, Origin: `http://127.0.0.1:${sitePort}` };
  }

  it('serves Open Graph tags for each page', async function () {
    const meta = (html, key) => {
      const m = new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)">`).exec(html);
      return m ? m[1] : null;
    };
    const home = await fetchJson('/', { headers: { Accept: 'text/html' } });
    assert.strictEqual(home.status, 200);
    assert.strictEqual(meta(home.body, 'og:title'), 'GOON SQUAD');
    assert.strictEqual(meta(home.body, 'og:url'), 'https://goon.vc/');
    assert.ok(/^G00N SQUAD: Star Citizen security and infiltration/.test(meta(home.body, 'og:description')), 'home description');
    assert.ok(/^https:\/\//.test(meta(home.body, 'og:image')), 'absolute og:image');

    const slashed = await fetchJson('/operations/PERMAFLEET/', { headers: { Accept: 'text/html' } });
    assert.strictEqual(slashed.status, 301);
    const permafleet = await fetchJson('/operations/PERMAFLEET', { headers: { Accept: 'text/html' } });
    assert.strictEqual(meta(permafleet.body, 'og:title'), 'PERMAFLEET — GOON SQUAD');
    assert.strictEqual(meta(permafleet.body, 'og:url'), 'https://goon.vc/operations/PERMAFLEET');
    assert.strictEqual(meta(permafleet.body, 'og:image'), 'https://goon.vc/hero-quantum.jpg');
    assert.strictEqual(meta(permafleet.body, 'twitter:card'), 'summary_large_image');
    assert.ok(permafleet.body.includes('<title>PERMAFLEET — GOON SQUAD</title>'));
    assert.strictEqual((permafleet.body.match(/property="og:title"/g) || []).length, 1, 'one block per page');

    // Link-preview bots often send Accept: */*.
    const events = await fetchJson('/events', { headers: { Accept: '*/*', 'User-Agent': 'Discordbot/2.0' } });
    assert.strictEqual(events.status, 200);
    assert.strictEqual(meta(events.body, 'og:title'), 'EVENTS — GOON SQUAD');

    const orgs = require('../contracts/organizations.json').organizations;
    if (orgs.length) {
      const org = orgs[0];
      const page = await fetchJson(`/organizations/${org.symbol.toLowerCase()}`, { headers: { Accept: 'text/html' } });
      assert.strictEqual(meta(page.body, 'og:title'), `${org.displayName || org.name} — GOON SQUAD`.replace(/&/g, '&amp;'));
    }

    const login = await fetchJson('/sessions', { headers: { Accept: 'text/html' } });
    assert.strictEqual(meta(login.body, 'og:title'), 'Login — GOON SQUAD');
    const api = await fetchJson('/sessions', { headers: { Accept: 'application/json' } });
    assert.ok(!String(api.body).includes('sessionId'), 'JSON /sessions never reaches the Hub');
  });

  it('escapes page metadata', function () {
    const pageMeta = require('../functions/pageMeta');
    const tags = pageMeta.renderMetaTags({
      path: '/x',
      title: 'A "quoted" <title>',
      description: '<strong>Bold</strong> &amp; plain',
      image: '/hero.jpg'
    }, { origin: 'https://goon.vc', name: 'GOON SQUAD' });
    assert.ok(tags.includes('content="A &quot;quoted&quot; &lt;title&gt;"'));
    assert.ok(tags.includes('<meta name="description" content="Bold &amp; plain">'));
    assert.ok(tags.includes('content="https://goon.vc/hero.jpg"'));
    const html = pageMeta.injectMeta('<title>Old</title><!-- page-meta -->old<!-- /page-meta -->', tags, 'New & co');
    assert.ok(html.startsWith('<title>New &amp; co</title>'));
    assert.ok(!html.includes('-->old<'), 'previous block replaced');
  });

  it('serves the GoonSPA HTML home', async function () {
    const res = await new Promise((resolve, reject) => {
      http.get({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/',
        headers: { Accept: 'text/html' }
      }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({
          status: incoming.statusCode,
          body: Buffer.concat(chunks).toString('utf8')
        }));
      }).on('error', reject);
    });
    assert.strictEqual(res.status, 200);
    assert.ok(/^<!doctype html>/i.test(res.body), 'doctype first so browsers stay out of quirks mode');
    assert.ok(/GOON SQUAD/i.test(res.body));
    assert.ok(res.body.includes('favicon.png'));
    assert.ok(res.body.includes('<meta name="theme-color" content="#520002">'));
    assert.ok(!/Star Citizen relay API/i.test(res.body));
    assert.strictEqual(require('../constants').FEATURES.headerLogin, false);
    const nav = /<p class="site-nav">([\s\S]*?)<\/p>/.exec(res.body)[1];
    assert.ok(!nav.includes('href="/sessions"'), 'no Login link in the header');
    const home = res.body.slice(res.body.indexOf('id="home-page"'), res.body.indexOf('</main>', res.body.indexOf('id="home-page"')));
    assert.ok(!home.includes('<iframe'), 'Discord widget iframe replaced');
    assert.ok(home.includes('id="discord-roster"'));
    assert.ok(/<a href="bitcoin:bc1q\w+"><code>bc1q\w+<\/code><\/a>/.test(home), 'footer address is a bitcoin: link');
    assert.ok(res.body.includes("'https://discord.com/api/guilds/' + \"1190527980120850493\" + '/widget.json'"));
    assert.ok(home.includes('id="home-overview-title">G00N SQUAD</h2>'));
    assert.ok(home.includes('PMC · Security / Infiltration · Recruiting'));
    assert.ok(!/hardcore/i.test(home), 'no "hardcore" on the front page');
    assert.ok(home.includes('Membership is by invitation only'));
    assert.ok(home.includes('<a href="/operations/PERMAFLEET/squadrons#squadron-apply">squadron application</a>'));
    const copy = [...home.matchAll(/<p class="home-copy">([\s\S]*?)<\/p>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
    assert.ok(home.includes('join PERMAFLEET directly by <a href="https://robertsspaceindustries.com/orgs/PERMAFLEET" target="_blank" rel="noopener noreferrer">applying on RSI</a>'), 'direct path into PERMAFLEET');
    assert.ok(copy.join(' ').split(/\s+/).length <= 90, 'front-page overview stays short');
    assert.ok(!copy.join(' ').includes('Esse quam videri'), 'the creed is not in the copy');
    assert.ok(/<\/p>\s*<p class="home-creed">Esse quam videri\.<\/p>/.test(home), 'creed on its own line after the copy');
    assert.ok(home.includes('href="/operations/PERMAFLEET/squadrons#squadron-apply">Apply for a squadron</a>'));
    assert.ok(!home.includes('apply to ALPHA'), 'ALPHA is earned, not applied for');
    assert.ok(home.includes('href="/organizations/G00N"'));
  });

  it('serves the PERMAFLEET operation page via SPA fallback', async function () {
    const res = await new Promise((resolve, reject) => {
      http.get({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/operations/PERMAFLEET',
        headers: { Accept: 'text/html' }
      }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({
          status: incoming.statusCode,
          body: Buffer.concat(chunks).toString('utf8')
        }));
      }).on('error', reject);
    });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('id="operation-permafleet"'));
    assert.ok(res.body.includes('/operations/PERMAFLEET'));
    assert.ok(res.body.includes('/hero-quantum.jpg'));
    const permafleet = res.body.slice(res.body.indexOf('id="operation-permafleet"'));
    const charterAt = permafleet.indexOf('id="permafleet-charter"');
    const squadronsAt = permafleet.indexOf('id="squadrons"');
    const redArmyAt = permafleet.indexOf('id="permafleet-red-army"');
    assert.ok(redArmyAt > 0, 'RED ARMY teaser on the operation page');
    assert.ok(permafleet.indexOf('class="op-pillars"') < charterAt && charterAt < squadronsAt && squadronsAt < redArmyAt, 'member orgs, then path to membership, then RED ARMY');
    assert.ok(permafleet.includes('data-red-army="teaser"'));
    const teaser = permafleet.slice(squadronsAt, redArmyAt);
    assert.ok(teaser.includes('<h2 id="permafleet-squadrons">Your path to membership</h2>'));
    assert.ok(teaser.includes('<a href="/operations/PERMAFLEET/squadrons">Your path to membership &raquo;</a>'));
    for (const id of ['bravo-squadron', 'rat-squadron', 'turtle-brigade', 'alpha-squadron', 'shellback']) {
      assert.ok(teaser.includes(`href="/operations/PERMAFLEET/squadrons/${id}"`), id);
    }
    assert.ok(!teaser.includes('<form'), 'the squadron application lives on the squadrons page');
    assert.strictEqual(res.body.split('id="operation-permafleet"').length, 2, 'unique id');
    assert.ok(res.body.includes("var movedSquadron = document.getElementById('squadron-' + window.location.hash.slice(1).toLowerCase());"), 'old #squadron links move to their pages');
    const voiceScript = res.body.slice(res.body.indexOf('var GUILD_IDS ='), res.body.indexOf('Promise.all(GUILD_IDS.map(fetchWidget))'));
    for (const guildId of ['1190527980120850493', '937681528790609970', '1145511542637482114', '1200935959961817088', '259387737331859466', '1376267243650023434']) {
      assert.ok(voiceScript.includes(guildId), guildId);
    }
    assert.ok(!voiceScript.includes('1439226629867044976'), 'AIMOS is no longer a member Discord');
    assert.strictEqual(voiceScript.split('1190527980120850493').length - 1, 1, 'INFN and DOUBLEDOGZ share G00N SQUAD');
    assert.ok(voiceScript.includes('membersInVoiceFromWidgets'), 'alliance widgets merge into one roster');
  });

  it('breaks PERMAFLEET squadrons out into their own pages', async function () {
    const meta = (html, key) => {
      const m = new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)">`).exec(html);
      return m ? m[1] : null;
    };
    const index = await fetchJson('/operations/PERMAFLEET/squadrons', { headers: { Accept: 'text/html' } });
    assert.strictEqual(index.status, 200);
    assert.strictEqual(meta(index.body, 'og:title'), 'PERMAFLEET Squadrons — GOON SQUAD');
    const page = index.body.slice(index.body.indexOf('<main id="squadrons-page"'));
    const squadrons = page.slice(0, page.indexOf('</main>'));
    assert.ok(squadrons.includes('<h1>Your path to membership</h1>'));
    const steps = [...squadrons.slice(squadrons.indexOf('<ol class="pf-path">'), squadrons.indexOf('</ol>')).matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]);
    assert.deepStrictEqual(steps, ['Join PERMAFLEET', 'Fly with the fleet', 'Get selected', 'Make the elite']);
    assert.ok(squadrons.includes('href="https://robertsspaceindustries.com/orgs/PERMAFLEET"'), 'apply on RSI');
    assert.ok(!/Prospect (IV|V|VI)\b/.test(squadrons), 'no rank gate on selection');
    const picksAt = squadrons.indexOf('id="squadron-picks"');
    assert.ok(picksAt > squadrons.indexOf('</ol>'), 'the squadrons follow the path');
    const applyAt = squadrons.indexOf('id="squadron-apply"');
    const eliteAt = squadrons.indexOf('id="squadron-elite"');
    const order = ['bravo-squadron', 'rat-squadron', 'turtle-brigade'].map((id) => squadrons.indexOf(`id="${id}"`));
    assert.ok(order.every((at, i) => at > picksAt && at < applyAt && (i === 0 || at > order[i - 1])), 'entry squadrons, then the application');
    assert.ok(applyAt < eliteAt, 'elite units follow the application');
    for (const id of ['alpha-squadron', 'shellback']) {
      assert.ok(squadrons.indexOf(`<article class="pf-squadron pf-squadron-elite" id="${id}">`) > eliteAt, id);
    }
    assert.ok(/id="bravo-squadron">\s*<p class="pf-squadron-entry">Selected by leadership<\/p>/.test(squadrons));
    assert.ok(/id="alpha-squadron">\s*<p class="pf-squadron-entry">Earned by performance<\/p>/.test(squadrons));
    assert.ok(!/apply (to|for) (ALPHA|SHELLBACK)/i.test(squadrons), 'elite units are earned, not applied for');
    assert.ok(!/ghost/i.test(squadrons), 'GHOST SQUADRON is not public');
    const application = squadrons.slice(applyAt, eliteAt);
    assert.ok(application.includes('<h2 id="squadron-apply-heading">Apply for a squadron</h2>'));
    assert.ok(application.includes('One application covers every squadron.'));
    const form = application.slice(application.indexOf('id="squadron-application-form"'), application.indexOf('</form>'));
    assert.ok(form.includes('action="https://docs.google.com/forms/d/e/1FAIpQLSdNqMmrcUJSSjzzTNzDQBIJ_foCL5m-EBp5nEQNIrlLNXMXVw/formResponse"'));
    assert.ok(form.includes('target="squadron-application-sink"'));
    assert.ok(/<input[^>]+name="entry\.1263490172"[^>]+required/.test(form), 'IGN');
    assert.ok(/<textarea[^>]+name="entry\.1476806575"[^>]+required/.test(form), 'reason');
    assert.ok(application.includes('name="squadron-application-sink"'));
    assert.ok(application.includes('href="https://forms.gle/GvUx3o1MuWtxJifT9"'));
    assert.strictEqual(index.body.split('action="https://docs.google.com/forms/').length, 2, 'one squadron application on the site');

    const alpha = await fetchJson('/operations/PERMAFLEET/squadrons/alpha-squadron', { headers: { Accept: 'text/html' } });
    assert.strictEqual(alpha.status, 200);
    assert.strictEqual(meta(alpha.body, 'og:title'), 'ALPHA SQUADRON — GOON SQUAD');
    assert.ok(meta(alpha.body, 'og:description').startsWith('Elite fighters · run by G00N SQUAD. The tip of the spear'));
    const alphaPage = alpha.body.slice(alpha.body.indexOf('<main id="squadron-alpha-squadron"'));
    const alphaMain = alphaPage.slice(0, alphaPage.indexOf('</main>'));
    assert.ok(alphaMain.includes('data-path="/operations/PERMAFLEET/squadrons/alpha-squadron"'));
    assert.ok(alphaMain.includes('<dt>How you get in</dt><dd>Earned by performance</dd>'));
    assert.ok(alphaMain.includes('<dt>Drawn from</dt><dd><a href="/operations/PERMAFLEET/squadrons/bravo-squadron">BRAVO SQUADRON</a></dd>'));
    assert.ok(!alphaMain.includes('<form'), 'no ALPHA-only application');

    const shellbackPage = index.body.slice(index.body.indexOf('<main id="squadron-shellback"'));
    const shellbackMain = shellbackPage.slice(0, shellbackPage.indexOf('</main>'));
    assert.ok(shellbackMain.includes('<dt>Drawn from</dt><dd><a href="/operations/PERMAFLEET/squadrons/turtle-brigade">TURTLE BRIGADE</a></dd>'));

    const bravoPage = index.body.slice(index.body.indexOf('<main id="squadron-bravo-squadron"'));
    const bravoMain = bravoPage.slice(0, bravoPage.indexOf('</main>'));
    assert.ok(bravoMain.includes('<dt>How you get in</dt><dd>Selected by leadership</dd>'));
    assert.ok(bravoMain.includes('<dt>Leads to</dt><dd><a href="/operations/PERMAFLEET/squadrons/alpha-squadron">ALPHA SQUADRON, for the top 5%</a></dd>'));
    assert.ok(bravoMain.includes('<a href="/operations/PERMAFLEET/squadrons#squadron-apply">Apply for a squadron &raquo;</a>'));
    assert.ok(bravoMain.includes('Not in PERMAFLEET yet?'));
    assert.ok(index.body.includes("document.body.classList.toggle('pf-section', isPermafleet || isSchedule || isSquadrons || !!squadronEl || isOperate || isOnboarding || isVotes || !!voteEl || isFederations || !!federationEl || isOrganizations || !!orgEl);"));
    const ids = [...index.body.matchAll(/\sid="([^"$]+)"/g)].map((m) => m[1]);
    assert.deepStrictEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], 'element ids are unique');
  });

  it('serves the PERMAFLEET schedule page via SPA fallback', async function () {
    const res = await new Promise((resolve, reject) => {
      http.get({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/operations/PERMAFLEET/schedule',
        headers: { Accept: 'text/html' }
      }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({
          status: incoming.statusCode,
          body: Buffer.concat(chunks).toString('utf8')
        }));
      }).on('error', reject);
    });
    assert.strictEqual(res.status, 200);
    const start = res.body.indexOf('id="permafleet-schedule"');
    assert.ok(start > 0);
    const page = res.body.slice(start, res.body.indexOf('</main>', start));
    const calendar = page.match(/<fabric-calendar[\s\S]*?<\/fabric-calendar>/);
    assert.ok(calendar, 'same <fabric-calendar> as /events');
    assert.ok(calendar[0].includes('board="/services/events/schedule.svg"'));
    assert.ok(calendar[0].includes('server="permafleet"'), 'pinned to the alliance servers together');
    assert.ok(!calendar[0].includes('src='), 'no server picker');
    assert.ok(calendar[0].includes('storage-key="goon.events.timeZone"'), 'shares the zone picked on /events');
    assert.ok(!page.includes('<img'), 'no static poster');
    assert.match(res.body, /<script src="\/scripts\/fabric-calendar\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    assert.deepStrictEqual(site.events.allianceServers(), [
      '1190527980120850493',
      '937681528790609970',
      '1145511542637482114',
      '1200935959961817088',
      '259387737331859466',
      '1376267243650023434'
    ], 'home, then every member org Discord on the roster');
  });

  it('serves the /operations index listing PERMAFLEET', async function () {
    const res = await new Promise((resolve, reject) => {
      http.get({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/operations',
        headers: { Accept: 'text/html' }
      }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({
          status: incoming.statusCode,
          body: Buffer.concat(chunks).toString('utf8')
        }));
      }).on('error', reject);
    });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('id="operations-page"'));
    assert.ok(res.body.includes('<h2 class="operation-name"><a href="/operations/PERMAFLEET">PERMAFLEET</a></h2>'));
    assert.ok(res.body.includes('href="/operations/PERMAFLEET/schedule">Weekly schedule</a>'));
    assert.ok(res.body.includes('class="operation-metrics" data-operation="permafleet"'), 'PERMAFLEET metrics strip');
    const page = res.body.slice(res.body.indexOf('id="operations-page"'));
    assert.strictEqual(page.slice(0, page.indexOf('</main>')).split('<article class="operation-card"').length, 2, 'PERMAFLEET is the only operation');
    assert.ok(res.body.includes("'/services/operations'") || res.body.includes('"/services/operations"'));
  });

  it('reports per-operation metrics without exposing member ids', async function () {
    const res = await fetchJson('/services/operations');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.gateway.status, 'disabled');
    const permafleet = res.json.operations.find((op) => op.id === 'permafleet');
    assert.strictEqual(permafleet.path, '/operations/PERMAFLEET');
    assert.strictEqual(permafleet.metrics.voice.last7Days.hours, 0);
    assert.ok(!('messages' in permafleet.metrics));
    assert.strictEqual(res.json.operations.length, 1);
  });

  it('reports global presence aggregates at /services/idlerpg', async function () {
    const res = await fetchJson('/services/idlerpg');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.gateway.status, 'disabled');
    assert.strictEqual(res.json.presentNow, 0);
    assert.strictEqual(res.json.uniquePlayers, 0);
    assert.strictEqual(typeof res.json.totalPresentHours, 'number');
    assert.deepStrictEqual(res.json.battles, { won: 0, lost: 0, total: 0 });
    assert.strictEqual(res.json.kills, 0);
    assert.deepStrictEqual(res.json.slain, []);
    assert.ok(!('players' in res.json) && !('users' in res.json), 'aggregates only');
    const page = await fetchJson('/resources', { headers: { Accept: 'text/html' } });
    const section = (id) => {
      const start = page.body.indexOf(`<main id="${id}"`);
      return page.body.slice(start, page.body.indexOf('</main>', start));
    };
    const resources = section('resources-page');
    assert.ok(resources.includes('id="idlerpg-card"'), 'IdleRPG card on /resources');
    assert.ok(resources.includes('id="presence-strip"'), 'presence metrics on the IdleRPG card');
    assert.ok(resources.includes('href="/services/idlerpg"'), 'links to the IdleRPG application');
    assert.ok(page.body.includes('"/services/idlerpg"'));
    assert.ok(!section('operations-page').includes('idlerpg'), 'IdleRPG is no longer on /operations');
    assert.ok(section('idlerpg-page').includes('<a href="/resources">&larr; Resources</a>'));
  });

  it('mounts the IdleRPG application at /services/idlerpg (page for browsers, JSON for clients)', async function () {
    const page = await fetchJson('/services/idlerpg', { headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } });
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('id="idlerpg-page"'));
    assert.ok(page.body.includes('id="idlerpg-players"'));
    assert.ok(page.body.includes('id="idlerpg-battles"'), 'battle statistics');
    assert.ok(page.body.includes('<th class="num">Kills</th><th>Weapon</th>'), 'kills and weapon columns');
    assert.ok(page.body.includes('<meta property="og:title" content="IDLERPG — GOON SQUAD">'), 'per-page Open Graph');
    assert.ok(page.body.includes('<link rel="canonical" href="https://goon.vc/services/idlerpg">'));
    assert.ok(page.body.includes('"/services/idlerpg/players"'));
    const res = await fetchJson('/services/idlerpg/players?limit=10');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(res.json.players, []);
    assert.strictEqual(res.json.count, 0);
  });

  it('gives each IdleRPG player a page under their player id, with its own link preview', async function () {
    const game = site.presence.game;
    const id = 'discord/users/111111111111111111';
    await game._registerUser({ id, name: 'Neorion' });
    await game._handleJoin({ user: id, channel: 'discord/channels/1236721094153732276' });
    await game.tick();
    try {
      const board = await fetchJson('/services/idlerpg/players');
      const playerId = board.json.players[0].id;
      assert.strictEqual(playerId, game.playerFor(id).id);
      const page = await fetchJson(`/services/idlerpg/players/${playerId}`, { headers: { Accept: 'text/html' } });
      assert.strictEqual(page.status, 200);
      assert.ok(page.body.includes('id="idlerpg-player-page"'));
      assert.ok(page.body.includes('<meta property="og:title" content="Neorion — IDLERPG — GOON SQUAD">'), 'per-player Open Graph');
      assert.ok(page.body.includes(`<link rel="canonical" href="https://goon.vc/services/idlerpg/players/${playerId}">`));
      const profile = await fetchJson(`/services/idlerpg/players/${playerId}`);
      assert.strictEqual(profile.status, 200);
      assert.strictEqual(profile.json.name, 'Neorion');
      assert.strictEqual(profile.json.rank, 1);
      assert.ok(!profile.body.includes('111111111111111111'), 'no member ids');
      assert.strictEqual((await fetchJson('/services/idlerpg/players/neorion')).status, 404, 'names are not page ids');
    } finally {
      const player = game.playerFor(id);
      if (player) delete game.content.players[player.id];
      delete game._accounts[id];
      delete game.content.users[id];
    }
  });

  it('serves the drills index and the melee rotation drill component at /drills', async function () {
    const index = await fetchJson('/drills', { headers: { Accept: 'text/html' } });
    assert.strictEqual(index.status, 200);
    assert.ok(index.body.includes('id="drills-page"'));
    assert.ok(index.body.includes('href="/drills/melee-rotation"'), 'index links to the drill');
    assert.ok(index.body.includes('<meta property="og:title" content="DRILLS — GOON SQUAD">'));

    const drill = await fetchJson('/drills/melee-rotation', { headers: { Accept: 'text/html' } });
    assert.strictEqual(drill.status, 200);
    assert.ok(drill.body.includes('<melee-rotation-drill class="drill-element" heading="Melee Rotation Drill"></melee-rotation-drill>'));
    assert.match(drill.body, /<script src="\/scripts\/melee-rotation-drill\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    assert.ok(drill.body.includes('<meta property="og:title" content="Melee Rotation Drill — GOON SQUAD">'), 'per-drill Open Graph');

    const script = await fetchJson('/scripts/melee-rotation-drill.js');
    assert.strictEqual(script.status, 200);
    assert.ok(script.body.includes("customElements.define('melee-rotation-drill'"));

    const old = await fetchJson('/drills/melee-rotation-drill.html', { headers: { Accept: 'text/html' } });
    assert.strictEqual(old.status, 302);

    const slash = await new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port: sitePort, path: '/drills/', headers: { Accept: 'text/html' } }, (incoming) => {
        incoming.resume();
        resolve({ status: incoming.statusCode, location: incoming.headers.location });
      }).on('error', reject);
    });
    assert.strictEqual(slash.status, 301);
    assert.strictEqual(slash.location, '/drills');
  });

  it('serves the tournaments index, created tournaments, and their records', async function () {
    const index = await fetchJson('/tournaments', { headers: { Accept: 'text/html' } });
    assert.strictEqual(index.status, 200);
    assert.ok(index.body.includes('id="tournaments-page"'));
    assert.ok(!index.body.includes('saturday-1v1'), 'no built-in tournament pages');
    assert.ok(index.body.includes('id="tournament-create-form"'), 'anyone can create a tournament');
    assert.ok(index.body.includes('<meta property="og:title" content="TOURNAMENTS — GOON SQUAD">'));
    assert.match(index.body, /<script src="\/scripts\/tournament-bracket\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    assert.match(index.body, /<script src="\/scripts\/tournaments\.js\?v=[0-9a-f]{12}" defer><\/script>/);

    const resources = index.body.slice(index.body.indexOf('id="resources-page"'));
    assert.ok(resources.slice(0, resources.indexOf('</main>')).includes('href="/tournaments"'), 'listed on /resources');

    const listing = await fetchJson('/services/tournaments');
    assert.strictEqual(listing.status, 200);
    assert.deepStrictEqual(listing.json.tournaments, []);

    const anonymous = (pathname, body) => fetchJson(pathname, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const pilot = await signedIn('300000000000000001');
    // remaeus: an operator and a G00N officer on record, so a moderator.
    const officer = await signedIn('420222636954615808');
    const post = (pathname, body, method = 'POST', headers = {}, as = pilot) => fetchJson(pathname, {
      method,
      headers: Object.assign({ 'Content-Type': 'application/json' }, as, headers),
      body: JSON.stringify(body)
    });
    const moderate = (pathname, body, headers = {}) => post(pathname, body, 'POST', headers, officer);
    assert.strictEqual((await anonymous('/services/tournaments', { name: 'Nope', startsAt: '2026-10-18T01:00:00Z' })).status, 401, 'signed out, nothing changes');
    assert.deepStrictEqual((await fetchJson('/services/tournaments')).json.viewer, { signedIn: false, moderator: false });
    assert.deepStrictEqual((await fetchJson('/services/tournaments', { headers: pilot })).json.viewer, { signedIn: true, moderator: false });
    assert.deepStrictEqual((await fetchJson('/services/tournaments', { headers: officer })).json.viewer, { signedIn: true, moderator: true });
    const created = await post('/services/tournaments', {
      name: 'Saturday 1v1',
      format: 'double-elimination',
      bestOf: 3,
      startsAt: '2026-10-18T01:00:00Z',
      timeZone: 'America/Chicago',
      players: ['VIPER', 'KESTREL']
    });
    assert.strictEqual(created.status, 201);
    assert.strictEqual(created.json.id, 'saturday-1v1/2026-10-17');
    assert.strictEqual((await post('/services/tournaments/saturday-1v1', {})).status, 405, 'tournaments are created from the index only');
    const record = `/services/tournaments/saturday-1v1/${created.json.slug}`;
    assert.strictEqual((await anonymous(`${record}/games`, { match: 'W1-1', side: 0, players: [0, 1] })).status, 401);
    for (let i = 0; i < 2; i++) assert.strictEqual((await post(`${record}/games`, { match: 'W1-1', side: 0, players: [0, 1] })).status, 200);
    const memberUndo = await post(`${record}/undo`, { match: 'W1-1' });
    assert.strictEqual(memberUndo.status, 403, 'undo is moderator work');
    assert.match(memberUndo.json.error, /PERMAFLEET officers/);
    assert.strictEqual((await post(`${record}/forfeits`, { match: 'L1-1', side: 0 })).status, 403, 'so is a DQ');
    const late = await post(`${record}/players`, { name: 'NOMAD' });
    assert.strictEqual(late.status, 409, 'a two-player bracket has no open seat');
    assert.match(late.json.error, /bracket is full/);
    for (const match of ['F1-1', 'F1-1']) await post(`${record}/games`, { match, side: 0 });
    const final = await fetchJson(record);
    assert.strictEqual(final.json.status, 'complete');
    assert.strictEqual(final.json.results.champion, 'VIPER');
    assert.strictEqual(final.json.locked, true);
    const locked = await moderate(`${record}/undo`, { match: 'F1-1' });
    assert.strictEqual(locked.status, 401, 'results are locked, even for an officer');
    assert.match(locked.json.error, /Unlock it with the password/);
    assert.strictEqual((await moderate(`${record}/forfeits`, { match: 'F1-1', side: 1 })).status, 401, 'no DQs after the champion either');
    const leagueDuels = async () => (await fetchJson('/services/leagues/open-league')).json.duels.filter((duel) => !duel.voided);
    assert.deepStrictEqual((await leagueDuels()).map((duel) => [duel.winner, duel.loser, duel.score, duel.source.path]), [
      ['VIPER', 'KESTREL', [2, 0], `/tournaments/saturday-1v1/${created.json.slug}`],
      ['VIPER', 'KESTREL', [2, 0], `/tournaments/saturday-1v1/${created.json.slug}`]
    ], 'every set played lands in the Open League');

    assert.strictEqual((await post(`${record}/unlock`, { password: 'test-password' })).status, 403, 'the password alone is not enough');
    assert.strictEqual((await post(`${record}/games`, { match: 'F1-1', side: 0 }, 'POST', { 'X-Tournament-Password': 'test-password' })).status, 403);
    assert.strictEqual((await moderate(`${record}/unlock`, { password: 'nope' })).status, 401);
    assert.strictEqual((await moderate(`${record}/unlock`, { password: 'test-password' })).status, 200);
    const unlocked = { 'X-Tournament-Password': 'test-password' };
    const reopened = await moderate(`${record}/undo`, { match: 'F1-1' }, unlocked);
    assert.strictEqual(reopened.status, 200);
    assert.deepStrictEqual([reopened.json.status, reopened.json.locked, reopened.json.results], ['live', true, null]);
    assert.strictEqual((await leagueDuels()).length, 0, 'a reopened tournament backs no duels');
    assert.strictEqual((await post(`${record}/games`, { match: 'F1-1', side: 0 })).status, 401, 'still locked while reopened');
    const rescored = await moderate(`${record}/games`, { match: 'F1-1', side: 0 }, unlocked);
    assert.strictEqual(rescored.json.results.champion, 'VIPER');
    assert.strictEqual((await leagueDuels()).length, 2, 'and is again once decided');

    for (let i = 0; i < 4; i++) assert.strictEqual((await moderate(`${record}/unlock`, { password: `guess-${i}` })).status, 401);
    const throttled = await moderate(`${record}/unlock`, { password: 'test-password' });
    assert.strictEqual(throttled.status, 429, 'five wrong passwords lock the address out for a while');
    assert.strictEqual((await fetchJson('/services/tournaments/saturday-1v1/2020-01-01')).status, 404);
    assert.strictEqual((await fetchJson('/services/tournaments/nope')).status, 404);
    assert.strictEqual((await fetchJson('/services/tournaments/saturday-1v1')).json.tournaments.length, 1);

    const recordPage = await fetchJson(`/tournaments/saturday-1v1/${created.json.slug}`, { headers: { Accept: 'text/html' } });
    assert.strictEqual(recordPage.status, 200);
    assert.ok(recordPage.body.includes('<meta property="og:title" content="Saturday 1v1 — 2026-10-17 — GOON SQUAD">'));
    assert.ok(recordPage.body.includes('Champion: VIPER; runner-up: KESTREL.'), 'link previews name the winners');
    const seriesPage = await fetchJson('/tournaments/saturday-1v1', { headers: { Accept: 'text/html' } });
    assert.ok(seriesPage.body.includes('<meta property="og:title" content="Saturday 1v1 — GOON SQUAD">'));

    const script = await fetchJson('/scripts/tournament-bracket.js');
    assert.strictEqual(script.status, 200);
    assert.ok(script.body.includes("customElements.define('tournament-bracket'"));

    const slash = await new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port: sitePort, path: '/tournaments/', headers: { Accept: 'text/html' } }, (incoming) => {
        incoming.resume();
        resolve({ status: incoming.statusCode, location: incoming.headers.location });
      }).on('error', reject);
    });
    assert.strictEqual(slash.status, 301);
    assert.strictEqual(slash.location, '/tournaments');
  });

  it('serves leagues: create, log duels, and Elo standings', async function () {
    const index = await fetchJson('/leagues', { headers: { Accept: 'text/html' } });
    assert.strictEqual(index.status, 200);
    assert.ok(index.body.includes('id="leagues-page"'));
    assert.ok(index.body.includes('id="league-create-form"'), 'any signed-in member can create a league');
    assert.ok(index.body.includes('id="league-signin"'), 'and the signed-out are pointed at sign-in');
    assert.ok(index.body.includes('<meta property="og:title" content="LEAGUES — GOON SQUAD">'));
    assert.match(index.body, /<script src="\/scripts\/leagues\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    const resources = index.body.slice(index.body.indexOf('id="resources-page"'));
    assert.ok(resources.slice(0, resources.indexOf('</main>')).includes('href="/leagues"'), 'listed on /resources');

    assert.deepStrictEqual((await fetchJson('/services/leagues')).json.leagues.map((league) => [league.id, league.kind]), [['open-league', 'perpetual']], 'one open league by default');
    const pilot = await signedIn('300000000000000002');
    const officer = await signedIn('420222636954615808');
    const send = (pathname, body, method = 'POST', as = pilot) => fetchJson(pathname, {
      method,
      headers: Object.assign({ 'Content-Type': 'application/json' }, as || {}),
      body: JSON.stringify(body)
    });
    assert.strictEqual((await send('/services/leagues', { name: 'Signed Out', kind: 'perpetual' }, 'POST', null)).status, 401);
    const created = await send('/services/leagues', { name: 'Friday Ladder', kind: 'seasonal', bestOf: 3 });
    assert.strictEqual(created.status, 201);
    assert.strictEqual(created.json.id, 'friday-ladder');
    const api = '/services/leagues/friday-ladder';
    const bad = await send(`${api}/duels`, { winner: 'VIPER', loser: 'KESTREL', bestOf: 3, score: [1, 0] });
    assert.strictEqual(bad.status, 400);
    assert.match(bad.json.error, /best of 3 ends 2–0 to 2–1/);
    const duel = await send(`${api}/duels`, { winner: 'VIPER', loser: 'KESTREL', bestOf: 3, score: [2, 1] });
    assert.strictEqual(duel.status, 201);
    assert.strictEqual(duel.json.seasons[0].standings[0].name, 'VIPER');
    assert.ok(duel.json.seasons[0].standings[0].rating > 1000);
    assert.strictEqual(duel.json.viewer.moderator, false);
    assert.strictEqual(duel.json.viewer.discord, true, 'a Discord sign-in logs duels');
    assert.strictEqual((await send(`${api}/duels/d1/void`, { reason: 'test' })).status, 403, 'voiding is moderator work');
    assert.strictEqual((await send(api, { tagline: 'Nope' }, 'PATCH')).status, 403);
    assert.strictEqual((await send(`${api}/seasons`, { name: 'Season 2' })).status, 403);
    assert.strictEqual((await send(`${api}/duels/d1/void`, { reason: 'test' }, 'POST', officer)).json.duels[0].voided.reason, 'test');
    assert.strictEqual((await send(`${api}/duels/d1/restore`, {}, 'POST', officer)).json.leader.name, 'VIPER');
    assert.strictEqual((await send(api, { tagline: 'Fridays at 8' }, 'PATCH', officer)).json.tagline, 'Fridays at 8');
    const season = await send(`${api}/seasons`, { name: 'Season 2' }, 'POST', officer);
    assert.strictEqual(season.status, 201);
    assert.strictEqual(season.json.seasons[0].champion, 'VIPER');
    assert.strictEqual((await fetchJson('/services/leagues/nope')).status, 404);
    assert.strictEqual((await send(`${api}/standings`, {})).status, 405);

    const page = await fetchJson('/leagues/friday-ladder', { headers: { Accept: 'text/html' } });
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('id="league-page"'));
    assert.ok(page.body.includes('<meta property="og:title" content="Friday Ladder — GOON SQUAD">'));
    assert.ok(page.body.includes('Season 2 of a seasonal league · 2 pilots'), 'link previews describe the league');
    const script = await fetchJson('/scripts/leagues.js');
    assert.strictEqual(script.status, 200);
  });

  it('redirects the old IdleRPG URLs to /services/idlerpg', async function () {
    const old = await fetchJson('/idlerpg', { headers: { Accept: 'text/html' } });
    assert.strictEqual(old.status, 302);
    const api = await new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port: sitePort, path: '/services/presence/players?limit=5' }, (incoming) => {
        incoming.resume();
        resolve({ status: incoming.statusCode, location: incoming.headers.location });
      }).on('error', reject);
    });
    assert.strictEqual(api.status, 308);
    assert.strictEqual(api.location, '/services/idlerpg/players?limit=5');
  });

  it('serves the organizations index and a page per member org in the PERMAFLEET section', async function () {
    const base = '/organizations';
    const res = await fetchJson(`${base}/IDBC`, { headers: { Accept: 'text/html' } });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('id="organizations-page"'));
    const siteNav = /<p class="site-nav">([\s\S]*?)<\/p>/.exec(res.body)[1];
    assert.ok(!siteNav.includes('Organizations') && !siteNav.includes('ORGANIZATIONS'), 'not in the site header');
    assert.ok(new RegExp(`id="operation-permafleet"[\\s\\S]*?Weekly ops schedule &raquo;</a> · <a href="${base}">Member organizations &raquo;</a>`).test(res.body), 'linked from PERMAFLEET');
    for (const symbol of ['G00N', 'INFN', 'TRDE', 'LCRP', 'DOUBLEDOGZ', '4MCONTRACT', 'IDBC', 'H0K', 'OBSX']) {
      assert.ok(res.body.includes(`id="org-${symbol}"`), `${symbol} page`);
      assert.ok(res.body.includes(`href="https://robertsspaceindustries.com/orgs/${symbol}"`), `${symbol} RSI link`);
      assert.ok(res.body.includes(`<li><a class="op-member" href="${base}/${symbol}">`), `${symbol} charter tile`);
    }
    assert.ok(res.body.includes('id="org-MB"'), 'MB page');
    assert.ok(res.body.includes(`<li><a class="op-member" href="${base}/MB">`), 'MB charter tile');
    assert.ok(res.body.includes('href="https://robertsspaceindustries.com/orgs/SMUS"'), 'Monkey Business is Space Monkey Universal Services on RSI');
    assert.ok(res.body.includes('Listed on RSI as <strong>Space Monkey Universal Services</strong>'));
    assert.ok(!res.body.includes('href="https://robertsspaceindustries.com/orgs/MB"'), 'the PERMAFLEET seat stays MB');
    assert.ok(!res.body.includes('id="org-AIMOS"'), 'AIMOS is not a member org');
    const charter = res.body.slice(res.body.indexOf('id="permafleet-charter"'), res.body.indexOf('</section>', res.body.indexOf('id="permafleet-charter"')));
    assert.ok(charter.includes('<img class="op-member-logo" src="https://robertsspaceindustries.com/media/9p4uiaylb9ci2r/logo/G00N-Logo.jpg" alt="" width="64" height="64" loading="lazy">'), 'charter tiles carry org logos');
    assert.ok(charter.includes('<span class="op-member-meta">[G00N] · 21 members</span>'));
    assert.ok(charter.includes('data-org-discord="G00N"'), 'charter tiles show Discord link status');
    assert.strictEqual(charter.split('<span class="op-member-tag" aria-hidden="true">Member</span>').length, 11, 'every tile is badged as a member');
    const tiles = [...charter.matchAll(/<li><a class="([^"]+)" href="([^"]+)">/g)].map((m) => `${m[1]} ${m[2]}`);
    assert.strictEqual(tiles[tiles.length - 1], 'op-member op-member-add /operations/PERMAFLEET/onboarding', 'last tile invites new orgs to onboarding');
    assert.ok(charter.includes('<span class="op-member-name">Your org here</span>'));
    assert.ok(res.body.includes('>Apply on RSI</a>'));
    assert.ok(res.body.includes('pf-section'), 'organizations pages are part of the PERMAFLEET section');

    const index = await fetchJson(base, { headers: { Accept: 'text/html' } });
    assert.strictEqual(index.status, 200);
    assert.ok(index.body.includes('<meta property="og:title" content="PERMAFLEET Organizations — GOON SQUAD">'));
    assert.ok(index.body.includes('<meta property="og:image" content="https://goon.vc/hero-quantum.jpg">'));
    const orgIndex = index.body.slice(index.body.indexOf('<main id="organizations-page"'));
    const ctaStart = orgIndex.indexOf('<section class="org-roster-cta" id="add-your-organization"');
    assert.ok(ctaStart >= 0, 'roster call to action is anchored');
    const cta = orgIndex.slice(ctaStart, orgIndex.indexOf('</section>', ctaStart));
    assert.ok(cta.includes('<h2 id="org-roster-cta-title">Want to add your organization to the roster?</h2>'));
    const hotline = /#embassy chat on the <a href="([^"]+)"/.exec(index.body)[1];
    assert.ok(cta.includes(`<a class="goon-button" href="${hotline}" target="_blank" rel="noopener noreferrer">Go to #embassy &raquo;</a>`), 'same Discord as the #embassy hotline');
    assert.ok(cta.includes('See <a href="/operations/PERMAFLEET/onboarding">how onboarding works</a>'), 'points org leaders at onboarding');
    assert.ok(orgIndex.indexOf('org-roster-cta') < orgIndex.indexOf('</main>'), 'on the index');
    assert.strictEqual(index.body.split('class="org-roster-cta"').length, 2, 'index only, not each org profile');
    assert.ok(orgIndex.includes('data-org-discord="IDBC"'), 'org cards show Discord link status');
    assert.match(index.body, /<script src="\/scripts\/organizations\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    const status = await fetchJson('/services/organizations');
    assert.strictEqual(status.status, 200);
    assert.deepStrictEqual(status.json.organizations.map((org) => org.symbol), ['G00N', 'INFN', 'TRDE', 'LCRP', 'DOUBLEDOGZ', '4MCONTRACT', 'IDBC', 'H0K', 'OBSX', 'MB']);
    assert.ok(status.json.organizations.every((org) => org.discord && typeof org.discord.linked === 'boolean'));
    assert.ok(!/\d{17,}/.test(status.body), 'no Discord ids');
    assert.ok(orgIndex.includes('id="red-army"'), 'RED ARMY teaser on the index');
    assert.ok(orgIndex.includes('Friends of the alliance. Not yet members, but those who enjoy the fight. Blood for the blood god.'));
    assert.ok(orgIndex.includes('href="/operations/red-army">RED ARMY roster'));
    assert.ok(res.body.includes('id="permafleet-red-army"'), 'RED ARMY below PERMAFLEET members');
    assert.notStrictEqual(res.body.indexOf('id="red-army"'), res.body.indexOf('id="permafleet-red-army"'));
  });

  it('serves RED ARMY as orgs and Discord servers that added the bot but are not alliance members', async function () {
    const old = await fetchJson('/red-army', { headers: { Accept: 'text/html' } });
    assert.strictEqual(old.status, 301);
    assert.strictEqual(old.headers.location, '/operations/red-army');
    const page = await fetchJson('/operations/red-army', { headers: { Accept: 'text/html' } });
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('<meta property="og:title" content="RED ARMY — GOON SQUAD">'));
    assert.ok(page.body.includes('Friends of the alliance. Not yet members, but those who enjoy the fight. Blood for the blood god.'));
    assert.ok(page.body.includes('id="red-army-page"'));
    assert.ok(page.body.includes('data-red-army="page"'));
    assert.ok(page.body.includes('href="/organizations">PERMAFLEET organizations</a>'));
    assert.ok(!/toggle\('pf-section'[^;]*isRedArmy/.test(page.body), 'RED ARMY is not a PERMAFLEET section');
    assert.match(page.body, /<script src="\/scripts\/red-army\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    const status = await fetchJson('/services/red-army');
    assert.strictEqual(status.status, 200);
    assert.deepStrictEqual(status.json.organizations.map((org) => org.symbol), ['RR', 'SHELLBACKS', 'RINTAK', 'SCHOMIES']);
    assert.strictEqual(status.json.organizations[0].name, "Robert's Rejects");
    assert.deepStrictEqual(status.json.organizations[0].officers, [{ name: 'mr_meaner' }]);
    assert.deepStrictEqual(status.json.organizations[1].officers, [{ name: 'Brock_85' }]);
    assert.ok(!status.json.organizations.some((org) => /diabolica/i.test(org.name)));
    assert.ok(status.json.servers.some((row) => row.name === 'DIA'));
    assert.ok(status.json.organizations.every((org) => org.discord && typeof org.discord.linked === 'boolean'));
    assert.ok(Array.isArray(status.json.servers));
    assert.ok(!/\d{17,}/.test(status.body), 'no Discord ids');
    assert.ok(!status.body.includes('discord:'), 'no account keys');
  });

  it('gives the PERMAFLEET section its own header menu', async function () {
    const res = await fetchJson('/operations/PERMAFLEET', { headers: { Accept: 'text/html' } });
    const start = res.body.indexOf('id="permafleet-header"');
    assert.ok(start > 0, 'PERMAFLEET header');
    assert.strictEqual(res.body.split('id="permafleet-header"').length, 2, 'one shared PERMAFLEET header');
    const header = res.body.slice(start, res.body.indexOf('</header>', start));
    assert.ok(header.includes('<a class="pf-header-home" href="/">&larr; GOON SQUAD</a>'));
    assert.ok(header.includes('<a class="pf-header-name" href="/operations/PERMAFLEET">PERMAFLEET</a>'));
    const labels = [...header.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => `${m[2]} ${m[1]}`);
    assert.deepStrictEqual(labels.slice(2), [
      'Overview /operations/PERMAFLEET',
      'Schedule /operations/PERMAFLEET/schedule',
      'Squadrons /operations/PERMAFLEET/squadrons',
      'Organizations /organizations',
      'Join https://discord.gg/permafleet'
    ]);
    assert.ok(!res.body.includes('class="op-nav"') && !res.body.includes('class="schedule-nav"'), 'replaces the per-page crumbs');
    assert.ok(res.body.includes("document.body.classList.toggle('pf-section', isPermafleet || isSchedule || isSquadrons || !!squadronEl || isOperate || isOnboarding || isVotes || !!voteEl || isFederations || !!federationEl || isOrganizations || !!orgEl);"));
    const teaserStart = res.body.indexOf('id="how-we-operate"');
    assert.ok(teaserStart > 0, 'megaparty teaser on the operation page');
    const teaser = res.body.slice(teaserStart, res.body.indexOf('</section>', teaserStart));
    assert.ok(teaser.includes('The megaparty'));
    assert.ok(teaser.includes('href="/operations/PERMAFLEET/how-we-operate">How we operate &raquo;</a>'));
    assert.ok(!header.includes('How we operate'), 'not in the PERMAFLEET menu');
  });

  it('serves the PERMAFLEET how-we-operate page for pilots', async function () {
    const res = await fetchJson('/operations/PERMAFLEET/how-we-operate', { headers: { Accept: 'text/html' } });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('<meta property="og:title" content="How we operate — PERMAFLEET — GOON SQUAD">'));
    assert.ok(res.body.includes('<meta property="og:url" content="https://goon.vc/operations/PERMAFLEET/how-we-operate">'));
    const start = res.body.indexOf('<main id="operate-page"');
    assert.ok(start > 0, 'operate page');
    const page = res.body.slice(start, res.body.indexOf('</main>', start));
    assert.ok(page.includes('megaparty'));
    assert.ok(page.includes('24/7'));
    assert.ok(page.includes('public PERMAFLEET voice channel on any member org'));
    assert.ok(page.includes('#beacon'));
    assert.ok(page.includes('<code>[PERMAFLEET]</code>'));
    assert.ok(page.includes('href="/operations/PERMAFLEET/schedule">Weekly ops schedule'));
    assert.ok(page.includes('href="/operations/PERMAFLEET/onboarding">Bring your org into the Protectorate'));
    assert.ok(page.includes('href="https://discord.com/channels/1190527980120850493/1205022843402977310"'), '#embassy');
    assert.ok(!page.includes('AIMOS'));
    assert.ok(!/\d{17,}/.test(page.replace(/https:\/\/discord\.com\/[^"]+/g, '')), 'no Discord ids outside Discord links');
    assert.ok(res.body.includes('var isOperate = path.toLowerCase() === "/operations/permafleet/how-we-operate";'));
  });

  it('serves the PERMAFLEET onboarding page for new member organizations', async function () {
    const res = await fetchJson('/operations/PERMAFLEET/onboarding', { headers: { Accept: 'text/html' } });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('<meta property="og:title" content="PERMAFLEET Onboarding — GOON SQUAD">'));
    assert.ok(res.body.includes('<meta property="og:url" content="https://goon.vc/operations/PERMAFLEET/onboarding">'));
    const start = res.body.indexOf('<main id="onboarding-page"');
    assert.ok(start > 0, 'onboarding page');
    const page = res.body.slice(start, res.body.indexOf('</main>', start));
    const steps = [...page.matchAll(/<li>\s*<h3>([^<]+)<\/h3>/g)].map((m) => m[1]);
    assert.deepStrictEqual(steps, ['Open an embassy', 'No org yet?', 'Name your officers', 'Set up your Discord']);
    const expectations = page.slice(page.indexOf('id="onboarding-expectations"'), page.indexOf('id="onboarding-benefits"'));
    assert.deepStrictEqual([...expectations.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1]), [
      'An #embassy channel',
      'A public PERMAFLEET voice channel',
      'The Prospect system'
    ], 'every member org keeps an #embassy, a public PERMAFLEET voice channel, and Prospect ranks');
    assert.ok(expectations.includes('<a href="/operations/PERMAFLEET/squadrons">How the ranks work &raquo;</a>'));
    assert.ok(page.includes('href="https://discord.com/channels/1190527980120850493/1205022843402977310"'), '#embassy');
    assert.ok(page.includes('Members of a PERMAFLEET member organization do not join the PERMAFLEET org.'));
    assert.ok(page.includes('Apply to one of our member orgs to receive permissions.'));
    assert.ok(page.includes('href="/organizations">Member organizations'), 'no org yet points at the member orgs');
    assert.ok(!page.includes('href="https://robertsspaceindustries.com/orgs/PERMAFLEET"'), 'member-org pilots are not sent to join PERMAFLEET');
    assert.ok(page.includes('href="/services/discord/invite"'), 'add the bot');
    assert.ok(page.includes('href="/operations/PERMAFLEET/squadrons"'));
    for (const symbol of ['G00N', 'INFN', 'TRDE', 'LCRP', 'DOUBLEDOGZ', '4MCONTRACT', 'IDBC', 'H0K', 'OBSX', 'MB']) {
      assert.ok(page.includes(`<li><a href="/organizations/${symbol}">[${symbol}] `), `${symbol} listed`);
      assert.ok(page.includes(`data-org-discord="${symbol}"`), `${symbol} Discord status`);
    }
    assert.ok(!page.includes('/organizations/AIMOS'), 'AIMOS is not listed');
    assert.ok(!/\d{17,}/.test(page.replace(/https:\/\/discord\.com\/[^"]+/g, '')), 'no Discord ids outside Discord links');
    assert.ok(res.body.includes('var isOnboarding = path.toLowerCase() === "/operations/permafleet/onboarding";'));
  });

  it('serves PERMAFLEET votes: the pages, the alliance federation, and officer-only writes', async function () {
    const res = await fetchJson('/operations/PERMAFLEET/votes', { headers: { Accept: 'text/html' } });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('<meta property="og:title" content="PERMAFLEET Votes — GOON SQUAD">'));
    assert.ok(res.body.includes('<main id="pf-votes-page" class="pf-page pf-votes" data-api="/services/alliance"'));
    assert.ok(res.body.includes('<main id="pf-vote-page"'));
    assert.match(res.body, /<script src="\/scripts\/alliance-votes\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    const proposalPage = await fetchJson('/operations/PERMAFLEET/votes/0123456789ab', { headers: { Accept: 'text/html' } });
    assert.strictEqual(proposalPage.status, 200, 'proposal pages are the SPA');

    const overview = await fetchJson('/services/alliance');
    assert.strictEqual(overview.status, 200);
    assert.strictEqual(overview.json.status, 'ready');
    assert.strictEqual(overview.json.name, 'PERMAFLEET');
    assert.deepStrictEqual(overview.json.federation.organizations.map((org) => org.symbol), ['G00N', 'INFN', 'TRDE', 'LCRP', 'DOUBLEDOGZ', '4MCONTRACT', 'IDBC', 'H0K', 'OBSX', 'MB']);
    assert.strictEqual(overview.json.federation.threshold, 6, 'majority of ten orgs');
    assert.strictEqual(overview.json.federation.id.length, 64);
    assert.deepStrictEqual(overview.json.you, { signedIn: false, officers: [] });
    assert.ok(!overview.body.includes('discord:'), 'no account keys');
    assert.ok(!/\d{17,}/.test(overview.body.replace(/https?:\/\/[^"]+/g, '').replace(/[0-9a-f]{64,}/g, '')), 'no Discord ids outside URLs and signed frames');

    const refused = await fetchJson('/services/alliance/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Adopt the charter' })
    });
    assert.strictEqual(refused.status, 401, 'officers sign in to propose');
    const voteRefused = await fetchJson('/services/alliance/proposals/0123456789ab/votes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ choice: 'yes' })
    });
    assert.strictEqual(voteRefused.status, 401, 'officers sign in to vote for their org');

    assert.strictEqual(overview.json.bridge.descriptor.type, 'FabricBridge');
    assert.deepStrictEqual(overview.json.bridge.descriptor.platforms, ['discord', 'fabric']);
    const bridge = await fetchJson('/services/alliance/bridge');
    assert.strictEqual(bridge.status, 200);
    assert.strictEqual(bridge.json.id, overview.json.bridge.id);
    const memberVote = await fetchJson('/services/alliance/proposals/0123456789ab/member-votes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ choice: 'yes' })
    });
    assert.strictEqual(memberVote.status, 401, 'members sign in to vote on the web');
  });

  it('serves /federations outside the PERMAFLEET menu, with the alliance federation', async function () {
    const res = await fetchJson('/federations', { headers: { Accept: 'text/html' } });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('<meta property="og:title" content="Federations — GOON SQUAD">'));
    assert.ok(res.body.includes('<main id="federations-page" class="pf-page pf-votes pf-federations" data-api="/services/alliance/federations"'));
    assert.ok(res.body.includes('<main id="federation-page"'));
    assert.match(res.body, /<script src="\/scripts\/federations\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    const header = res.body.slice(res.body.indexOf('id="permafleet-header"'), res.body.indexOf('</header>', res.body.indexOf('id="permafleet-header"')));
    assert.ok(!header.includes('/federations') && !header.includes('/votes'), 'neither federations nor votes are in the PERMAFLEET menu');

    const list = await fetchJson('/services/alliance/federations');
    assert.strictEqual(list.status, 200);
    const overview = await fetchJson('/services/alliance');
    const alliance = list.json.federations.find((row) => row.kind === 'alliance' && row.current);
    assert.strictEqual(alliance.id, overview.json.federation.id);
    assert.strictEqual(alliance.path, `/federations/${alliance.id.slice(0, 12)}`);
    assert.strictEqual(overview.json.federation.path, alliance.path);

    const page = await fetchJson(alliance.path, { headers: { Accept: 'text/html' } });
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('<meta property="og:title" content="PERMAFLEET federation — GOON SQUAD">'));
    assert.ok(page.body.includes('id="federation-view"><p class="pf-intro">Loading…</p>'), 'the visible count is filled in by the client');
    const scriptSrc = res.body.match(/<script src="(\/scripts\/federations\.js\?v=[0-9a-f]{12})" defer><\/script>/);
    assert.ok(scriptSrc);
    const source = await fetchJson(scriptSrc[1]);
    assert.strictEqual(source.status, 200);
    assert.ok(source.body.includes('${fed.threshold} of ${fed.members}'));
    assert.ok(source.body.includes('member orgs'));
    const detail = await fetchJson(`/services/alliance/federations/${alliance.shortId}`);
    assert.strictEqual(detail.status, 200);
    assert.strictEqual(detail.json.kind, 'alliance');
    assert.strictEqual(detail.json.threshold, alliance.threshold);
    assert.strictEqual(detail.json.members, alliance.members);
    assert.ok(detail.json.members >= detail.json.threshold);
    assert.deepStrictEqual(detail.json.organizations.map((org) => org.symbol), overview.json.federation.organizations.map((org) => org.symbol));
    assert.ok(!detail.body.includes('discord:'), 'no account keys');
    assert.strictEqual((await fetchJson('/services/alliance/federations/000000000000')).status, 404);
  });

  it('lists the breakdown planner on /resources and serves it at /resources/breakdown-tool', async function () {
    const page = await fetchJson('/resources', { headers: { Accept: 'text/html' } });
    const start = page.body.indexOf('id="resources-page"');
    const resources = page.body.slice(start, page.body.indexOf('</main>', start));
    assert.ok(resources.includes('href="/resources/breakdown-tool">Breakdown planner</a>'));
    assert.ok(resources.includes('href="/resources/pdc-dashboard">PDC Dashboard</a>'));
    assert.ok(resources.includes('href="/resources/navigator">Navigator</a>'));
    const tool = await fetchJson('/resources/breakdown-tool', { headers: { Accept: 'text/html' } });
    assert.strictEqual(tool.status, 200);
    assert.ok(tool.body.includes('id="site-header"'));
    assert.ok(tool.body.includes('id="tool-breakdown-tool"'));
    assert.ok(tool.body.includes('<h1>Breakdown planner</h1>'));
    assert.ok(tool.body.includes('href="/resources">&larr; Resources</a>'));
    assert.ok(tool.body.includes('data-script="/tool-scripts/breakdown-planner.js"'));
    const script = await fetchJson('/tool-scripts/breakdown-planner.js');
    assert.strictEqual(script.status, 200);
    assert.ok(script.body.includes('function drawPlan'));
    assert.ok(!tool.body.includes('class="voice"'));
    assert.ok(!script.body.includes('function load()'));
    const moved = await fetchJson('/resources/breakdown-planner.html', { headers: { Accept: 'text/html' } });
    assert.strictEqual(moved.status, 302);
    assert.strictEqual(moved.headers.location, '/resources/breakdown-tool');
    const oldIndex = await fetchJson('/tools', { headers: { Accept: 'text/html' } });
    assert.strictEqual(oldIndex.status, 302);
    assert.strictEqual(oldIndex.headers.location, '/resources');
    const oldTool = await fetchJson('/tools/breakdown-planner', { headers: { Accept: 'text/html' } });
    assert.strictEqual(oldTool.status, 302);
    assert.strictEqual(oldTool.headers.location, '/resources/breakdown-tool');
    const pdc = await fetchJson('/resources/pdc-dashboard', { headers: { Accept: 'text/html' } });
    assert.strictEqual(pdc.status, 200);
    assert.ok(pdc.body.includes('id="tool-pdc-dashboard"'));
    assert.ok(pdc.body.includes('<h1>PDC Loadout Lab</h1>'));
    assert.ok(pdc.body.includes('data-script="/tool-scripts/pdc-dashboard.js"'));
    const pdcScript = await fetchJson('/tool-scripts/pdc-dashboard.js');
    assert.strictEqual(pdcScript.status, 200);
    assert.ok(pdcScript.body.includes('pdc-loadout-v1'));
    const nav = await fetchJson('/resources/navigator', { headers: { Accept: 'text/html' } });
    assert.strictEqual(nav.status, 200);
    assert.ok(nav.body.includes('id="tool-navigator"'));
    assert.ok(nav.body.includes('<h1>Navigator</h1>'));
    assert.ok(nav.body.includes('data-script="/tool-scripts/navigator.js"'));
    const navScript = await fetchJson('/tool-scripts/navigator.js');
    assert.strictEqual(navScript.status, 200);
    assert.ok(navScript.body.includes('function createNavigator'));
    const navData = await fetchJson('/tool-scripts/navigator.json');
    assert.strictEqual(navData.status, 200);
    assert.ok(navData.body.includes('"Hurston"'));
  });

  it('serves /resources with a dedicated GoonCitizen page', async function () {
    const res = await new Promise((resolve, reject) => {
      http.get({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/resources/gooncitizen',
        headers: { Accept: 'text/html' }
      }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({
          status: incoming.statusCode,
          body: Buffer.concat(chunks).toString('utf8')
        }));
      }).on('error', reject);
    });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('<a href="/resources">RESOURCES</a>'));
    assert.ok(res.body.includes('id="resources-page"'));
    assert.ok(res.body.includes('<h2 class="operation-name"><a href="/resources/gooncitizen">GoonCitizen</a></h2>'));
    assert.ok(res.body.includes('id="gooncitizen-page"'));
    assert.ok(res.body.includes('Fly with your group'));
    assert.ok(res.body.includes('href="https://github.com/GoonCitizen/star-citizen-live"'));
    const manifest = require('../assets/downloads/gooncitizen/index.json');
    for (const file of manifest.files) {
      assert.ok(res.body.includes(`href="${file.href}" data-download download>`), `${file.platform} download`);
      assert.ok(res.body.includes(`sha256 ${file.sha256}`), `${file.platform} checksum`);
    }
    if (manifest.files.length) {
      assert.ok(res.body.includes('class="goon-button download-fallback"'), 'Discord fallback when no installer is on the server');
      assert.ok(res.body.includes("querySelectorAll('a[data-download]')"), 'availability check');
    }
  });

  it('highlights Passport on /resources and serves its ZIP and CRX page', async function () {
    const page = await fetchJson('/resources/passport', { headers: { Accept: 'text/html' } });
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('<title>Fabric Passport — GOON SQUAD</title>'));
    const index = page.body.slice(page.body.indexOf('id="resources-page"'));
    const hero = index.slice(index.indexOf('<section class="resources-hero"'), index.indexOf('<div class="operations-grid">'));
    assert.ok(hero.includes('<h2><a href="/resources/passport">Fabric Passport</a></h2>'), 'the hero sits above the cards');
    assert.ok(hero.includes('src="/resources/passport.png"'));
    assert.ok(index.includes('<h2 class="operation-name"><a href="/resources/passport">Fabric Passport</a></h2>'), 'and has a card');
    const passport = page.body.slice(page.body.indexOf('<main id="passport-page"'));
    const main = passport.slice(0, passport.indexOf('</main>'));
    assert.ok(main.includes('Load unpacked'));
    assert.ok(main.includes('mpmnhofkfijhfjpjkdkmbndmpnkpaoem'), 'the CRX extension id');
    const manifest = require('../assets/downloads/passport/index.json');
    assert.deepStrictEqual(manifest.files.map((f) => f.platform).sort(), ['crx', 'zip']);
    for (const file of manifest.files) {
      assert.ok(main.includes(`href="${file.href}" data-download download>`), `${file.platform} download`);
      assert.ok(main.includes(`sha256 ${file.sha256}`), `${file.platform} checksum`);
    }
    assert.ok(page.body.includes('document.getElementById("passport-page")'), 'availability check');
  });

  it('hosts the community tools under /resources', async function () {
    const page = await fetchJson('/resources/headhunters-rep-ledger', { headers: { Accept: 'text/html' } });
    assert.strictEqual(page.status, 200);
    for (const id of ['headhunters-rep-ledger', 'permafleet-org-chart']) {
      assert.ok(page.body.includes(`<main class="tool-page" id="tool-${id}" data-path="/resources/${id}"`), id);
      assert.ok(page.body.includes(`data-script="/tool-scripts/${id}.js"`), `${id} script`);
      assert.ok(page.body.includes(`<h2 class="operation-name"><a href="/resources/${id}">`), `${id} card`);
    }
    assert.ok(page.body.includes('id="hh-rep"'), 'ledger ids are prefixed');
    assert.ok(page.body.includes('id="pfo-tree"'));
    assert.ok(!/<link[^>]+fonts\.googleapis/.test(page.body), 'no outside fonts');
    for (const id of ['headhunters-rep-ledger', 'permafleet-org-chart']) {
      const script = await fetchJson(`/tool-scripts/${id}.js`);
      assert.strictEqual(script.status, 200, `${id} script served`);
    }
  });

  it('serves the 1v1 leaderboard under /resources and on the BRAVO SQUADRON page', async function () {
    const page = await fetchJson('/resources/1v1-leaderboard', { headers: { Accept: 'text/html' } });
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('<title>1v1 Leaderboard — GOON SQUAD</title>'));
    assert.ok(page.body.includes('<h2 class="operation-name"><a href="/resources/1v1-leaderboard">1v1 Leaderboard</a></h2>'), 'resources card');
    assert.ok(page.body.includes('<main id="leaderboard-page" class="leaderboard-page">'));
    assert.ok(page.body.includes('href="https://discord.com/channels/1190527980120850493/1229937640116064276"'), 'challenge link to #1v1-challenges');
    const bravo = page.body.slice(page.body.indexOf('id="squadron-bravo-squadron"'));
    const bravoPage = bravo.slice(0, bravo.indexOf('</main>'));
    assert.ok(bravoPage.includes('<section class="pf-duels" aria-labelledby="bravo-squadron-duels-heading">'), 'BRAVO shows the ladder');
    assert.ok(bravoPage.includes('data-duel-board data-limit="10"'));
    assert.ok(bravoPage.includes('href="/resources/1v1-leaderboard"'));
    assert.strictEqual(page.body.split('class="pf-duels"').length, 2, 'only BRAVO SQUADRON');

    const res = await fetchJson('/services/leaderboards/1v1');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.champion, '[G00N] Ace');
    assert.deepStrictEqual(res.json.ladder, [{ rank: 1, name: '[G00N] Ace' }, { rank: 2, name: 'latecomer' }]);
    assert.ok(!res.body.includes('"111"'), 'no Discord ids');
  });

  it('serves the clip library, timeline, and projects to everyone, and saves only for members', async function () {
    const page = await fetchJson('/clips', { headers: { Accept: 'text/html' } });
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('<title>CLIPS — GOON SQUAD</title>'));
    assert.ok(page.body.includes('<main id="clips-page" class="clips-page" data-api="/services/clips" data-base="/clips" data-timeline="/clips/timeline"'));
    assert.ok(page.body.includes('<clip-library></clip-library>'));
    assert.ok(page.body.includes('<main id="clip-timeline-page"'));
    assert.ok(page.body.includes('<main id="clip-project-page"'));
    assert.match(page.body, /<script src="\/scripts\/clip-library\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    assert.match(page.body, /<script src="\/scripts\/clip-timeline-editor\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    assert.ok(page.body.includes('<h2 class="operation-name"><a href="/clips">Clips</a></h2>'), 'resources card');
    const timeline = await fetchJson('/clips/timeline?session=s-1', { headers: { Accept: 'text/html' } });
    assert.strictEqual(timeline.status, 200);
    assert.ok(timeline.body.includes('<title>CLIP TIMELINE — GOON SQUAD</title>'));
    const project = await fetchJson('/clips/projects/abc123', { headers: { Accept: 'text/html' } });
    assert.strictEqual(project.status, 200);

    for (const [file, element] of [['clip-library.js', 'clip-library'], ['clip-timeline-editor.js', 'clip-timeline-editor']]) {
      const script = await fetchJson(`/scripts/${file}`, { headers: { Accept: '*/*' } });
      assert.strictEqual(script.status, 200);
      assert.ok(script.body.includes(`customElements.define('${element}'`));
    }

    for (const pathname of ['/services/clips', '/services/clips/sessions', '/services/clips/projects']) {
      const res = await fetchJson(pathname);
      assert.strictEqual(res.status, 200, pathname);
    }
    const library = await fetchJson('/services/clips');
    assert.deepStrictEqual(library.json.viewer, { signedIn: false, name: null });
    const create = await fetchJson('/services/clips/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Open cut' }) });
    assert.strictEqual(create.status, 401, create.body);
    assert.match(create.json.error, /Sign in/);
    assert.deepStrictEqual((await fetchJson('/services/clips/projects')).json.projects, [], 'nothing was saved');
  });

  it('serves the developer briefing under /resources, and sends the old addresses there', async function () {
    const page = await fetchJson('/resources/developers', { headers: { Accept: 'text/html' } });
    assert.strictEqual(page.status, 200);
    assert.ok(page.body.includes('Building on Fabric'), 'the briefing, not the site shell');
    assert.ok(!page.body.includes('id="clips-page"'));
    assert.match(page.headers['content-security-policy'], /default-src 'none'/);
    for (const old of ['/developers', '/developers.html', '/resources/developers.html']) {
      const res = await new Promise((resolve, reject) => {
        http.get({ hostname: '127.0.0.1', port: sitePort, path: old, headers: { Accept: 'text/html' } }, (incoming) => {
          incoming.resume();
          resolve({ status: incoming.statusCode, location: incoming.headers.location });
        }).on('error', reject);
      });
      assert.strictEqual(res.status, 302, old);
      assert.strictEqual(res.location, '/resources/developers', old);
    }
    const resources = await fetchJson('/resources', { headers: { Accept: 'text/html' } });
    assert.ok(resources.body.includes('<a href="/resources/developers">Developers</a>'), 'resources card');
  });

  it('redirects /permafleet to the PERMAFLEET operation page', async function () {
    const res = await new Promise((resolve, reject) => {
      http.get({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/permafleet',
        headers: { Accept: 'text/html' }
      }, (incoming) => {
        incoming.resume();
        resolve({ status: incoming.statusCode, location: incoming.headers.location });
      }).on('error', reject);
    });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.location, '/operations/PERMAFLEET');
  });

  it('refuses a cookie-bearing write from a sibling host, and allows it from this origin', async function () {
    const post = (origin) => new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/services/bounties',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: 'goon.member=whatever', Origin: origin }
      }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({ status: incoming.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('error', reject);
      req.end('target=someone&reward=1000');
    });
    const sibling = await post('https://relay.goon.vc');
    assert.strictEqual(sibling.status, 403);
    assert.strictEqual(JSON.parse(sibling.body).error, 'Cross-origin request refused');
    const own = await post(`http://127.0.0.1:${sitePort}`);
    assert.notStrictEqual(own.status, 403, 'a page on this origin reaches the service');
  });

  it('sends nosniff and no X-Powered-By on pages, static files, and JSON', async function () {
    const head = (path, accept) => new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port: sitePort, path, headers: { Accept: accept } }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({ status: incoming.statusCode, headers: incoming.headers, body: Buffer.concat(chunks).toString('utf8') }));
      }).on('error', reject);
    });
    for (const [path, accept] of [['/', 'text/html'], ['/fonts/fonts.css', 'text/css'], ['/fonts/rajdhani-latin-400-normal.woff2', '*/*'], ['/services/members', 'application/json'], ['/no-such-page', 'text/html']]) {
      const res = await head(path, accept);
      assert.strictEqual(res.headers['x-content-type-options'], 'nosniff', `${path} is never sniffed`);
      assert.strictEqual(res.headers['x-powered-by'], undefined, `${path} does not name the stack`);
    }
    const css = await head('/fonts/fonts.css', 'text/css');
    assert.strictEqual(css.status, 200);
    assert.ok(/^text\/css/.test(css.headers['content-type']), 'nosniff needs the stylesheet labeled as one');
    const stale = await head('/index.original.html', 'text/html');
    assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(stale.body), 'the old home page copy, which called Google Fonts, is gone');
  });

  it('serves the login page at /sessions with Discord and Passport, and no one may frame it', async function () {
    const res = await new Promise((resolve, reject) => {
      http.get({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/sessions',
        headers: { Accept: 'text/html' }
      }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({
          status: incoming.statusCode,
          headers: incoming.headers,
          body: Buffer.concat(chunks).toString('utf8')
        }));
      }).on('error', reject);
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers['content-security-policy'], documentPolicy(res.body));
    assert.ok(/frame-ancestors 'none'/.test(res.headers['content-security-policy']));
    assert.ok(res.body.includes('id="login-page"'));
    assert.ok(res.body.includes('id="login-discord"'));
    assert.ok(res.body.includes('id="login-passport"'));
    assert.ok(!res.body.includes('id="login-desktop"'), 'desktop apps sign through Passport');
    assert.ok(res.body.includes("type: 'PASSPORT_CHALLENGE'"));
    assert.ok(res.body.includes('[channel.port2]'), 'Passport answers on a private MessagePort');
    assert.ok(!res.body.includes("'FABRIC_MESSAGE'"), 'no v1 page messages');
    assert.ok(res.body.includes('/services/members/passport/challenges'));
    assert.ok(!res.body.includes('FABRIC_SITE_LOGIN_REQUEST'), 'no Hub session');
    assert.ok(res.body.includes('class="footer-login-button" href="/sessions"'));
    assert.ok(!res.body.includes('member-login'));

    const home = await fetchJson('/', { headers: { Accept: 'text/html' } });
    const homePolicy = home.headers['content-security-policy'];
    assert.ok(/(^|; )frame-ancestors 'none'(;|$)/.test(homePolicy), 'no page of the site may be framed');
    assert.ok(/(^|; )object-src 'none'(;|$)/.test(homePolicy));
    assert.ok(/(^|; )base-uri 'none'(;|$)/.test(homePolicy));
    assert.ok(!/unsafe-inline|unsafe-eval/.test(homePolicy), 'no inline script runs unless hashed');
    const scriptSources = homePolicy.split('; ').find((d) => d.startsWith('script-src ')).split(' ').slice(1);
    const inline = [...home.body.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)].filter((m) => !/\bsrc=/.test(m[1] || ''));
    assert.ok(inline.length > 0);
    for (const m of inline) {
      const hash = `'sha256-${require('crypto').createHash('sha256').update(m[2], 'utf8').digest('base64')}'`;
      assert.ok(scriptSources.includes(hash), 'every inline script the page serves is allowed by its hash');
    }
    assert.ok(/(^|; )form-action 'self' https:\/\/docs\.google\.com(;|$)/.test(homePolicy), 'the squadron application may post to its Google Form');

    const adminPage = await fetchJson('/admin', { headers: { Accept: 'text/html' } });
    assert.strictEqual(adminPage.status, 200);
    assert.strictEqual(adminPage.headers['content-security-policy'], homePolicy);
    assert.ok(adminPage.body.includes('id="admin-page"'));
    assert.ok(adminPage.body.includes('Organization setup'));
    assert.ok(adminPage.body.includes('<title>Admin — GOON SQUAD</title>'));
    assert.match(adminPage.body, /<script src="\/scripts\/admin\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    const adminApi = await fetchJson('/services/admin');
    assert.strictEqual(adminApi.status, 401);
    assert.strictEqual(adminApi.json.error, 'Not signed in');

    const campaignsPage = await fetchJson('/campaigns', { headers: { Accept: 'text/html' } });
    assert.strictEqual(campaignsPage.status, 200);
    assert.strictEqual(campaignsPage.headers['content-security-policy'], homePolicy);
    assert.ok(campaignsPage.body.includes('id="campaigns-page"'));
    assert.ok(campaignsPage.body.includes('<title>Campaigns — GOON SQUAD</title>'));
    assert.match(campaignsPage.body, /<script src="\/scripts\/campaigns\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    const campaignsApi = await fetchJson('/services/campaigns');
    assert.strictEqual(campaignsApi.status, 401);
    assert.strictEqual(campaignsApi.json.error, 'Not signed in');
  });

  it('issues Passport challenges for the site origin without a Hub', async function () {
    const { readChallenge } = require('@fabric/core/types/passport');
    const res = await fetchJson('/services/members/passport/challenges', { method: 'POST', headers: { Accept: 'application/json' } });
    assert.strictEqual(res.status, 200, JSON.stringify(res.json));
    const read = readChallenge(res.json.challenge);
    assert.ok(read.ok, read.error);
    assert.strictEqual(read.challenge.origin, 'http://127.0.0.1:' + sitePort);
    assert.ok(/^goon\.passport=[0-9a-f]{64};/.test([].concat(res.headers['set-cookie'])[0]));
  });

  it('serves the waiting area for Discord sign-ins awaiting review', async function () {
    const res = await fetchJson('/waiting', { headers: { Accept: 'text/html' } });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('id="waiting-page"'));
    assert.ok(res.body.includes('data-path="/waiting"'));
    assert.match(res.body, /<script src="\/scripts\/waiting\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    assert.ok(res.body.includes('<title>Waiting area — GOON SQUAD</title>'), 'its own link preview');
    assert.ok(res.body.includes('var waitingPath = "/waiting";'), 'the login page points waiting members there');
    const script = await fetchJson('/scripts/waiting.js');
    assert.strictEqual(script.status, 200);
  });

  it('serves /members and member profiles, and a profile link for signed-in members', async function () {
    const index = await fetchJson('/members', { headers: { Accept: 'text/html' } });
    assert.strictEqual(index.status, 200);
    assert.ok(index.body.includes('id="members-page"'));
    assert.ok(index.body.includes('id="member-page"'));
    assert.match(index.body, /<script src="\/scripts\/members\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    assert.ok(index.body.includes('<title>Members — GOON SQUAD</title>'));
    const nav = /<p class="site-nav">([\s\S]*?)<\/p>/.exec(index.body)[1];
    assert.ok(!nav.includes('/members') && !nav.includes('PROFILE'), 'no profile link in the header');
    assert.ok(index.body.includes('<footer id="site-member-footer" class="site-member-footer" hidden>'), 'the footer card stands in where a page has no footer of its own');
    assert.ok(index.body.includes("el.classList.toggle('footer-member', !!member);"), 'footer Login buttons become the member card');
    assert.ok(index.body.includes('var membersPath = "/members";'));
    assert.ok(index.body.includes('id="member-add-discord"') && index.body.includes('id="member-add-passport"'), 'profiles add accounts');
    assert.ok(index.body.includes('window.goonPassport = askPassport;'), 'every page can link Passport');
    assert.ok(index.body.includes('id="member-rename-choice"'), 'profiles pick a display name');
    assert.ok(index.body.includes('window.goonMember = markMember;'), 'a rename redraws the footer card');

    const profile = await fetchJson('/members/0123456789abcdef', { headers: { Accept: 'text/html' } });
    assert.strictEqual(profile.status, 200);
    assert.ok(profile.body.includes('<title>Member profile — GOON SQUAD</title>'), 'a preview that names no one');
    const slash = await fetchJson('/members/0123456789abcdef/', { headers: { Accept: 'text/html' } });
    assert.strictEqual(slash.status, 301);

    assert.strictEqual((await fetchJson('/services/members/directory')).status, 401);
    assert.strictEqual((await fetchJson('/scripts/members.js')).status, 200);
  });

  it('redirects the retired /members/login page to /sessions', async function () {
    const res = await new Promise((resolve, reject) => {
      http.get({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/members/login',
        headers: { Accept: 'text/html' }
      }, (incoming) => {
        incoming.resume();
        resolve({ status: incoming.statusCode, location: incoming.headers.location });
      }).on('error', reject);
    });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.location, '/sessions');
  });

  it('serves the /events page and links it from the home nav', async function () {
    const res = await new Promise((resolve, reject) => {
      http.get({
        hostname: '127.0.0.1',
        port: sitePort,
        path: '/events',
        headers: { Accept: 'text/html' }
      }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({
          status: incoming.statusCode,
          body: Buffer.concat(chunks).toString('utf8')
        }));
      }).on('error', reject);
    });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('id="events-page"'));
    const page = res.body.slice(res.body.indexOf('id="events-page"'), res.body.indexOf('</main>', res.body.indexOf('id="events-page"')));
    const calendar = page.match(/<fabric-calendar[\s\S]*?<\/fabric-calendar>/);
    assert.ok(calendar, 'page is one <fabric-calendar>');
    assert.ok(calendar[0].includes('board="/services/events/schedule.svg"') && calendar[0].includes('src="/services/events"'));
    assert.ok(calendar[0].includes('description="Upcoming scheduled events from every Discord server we fly with."'));
    assert.ok(!/<h1|<select|<button|<p /.test(page.replace(calendar[0], '').replace(/<footer>[\s\S]*<\/footer>/, '')), 'nothing outside the calendar but the footer');
    assert.ok(/<footer>[\s\S]*href="\/services\/discord\/invite"[^>]*>Add our bot to your Discord<\/a>/.test(page), 'add-bot button in the footer');
    assert.match(res.body, /<script src="\/scripts\/fabric-calendar\.js\?v=[0-9a-f]{12}" defer><\/script>/);
    const getScript = (pathname) => new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: sitePort, path: pathname }, (incoming) => {
        const chunks = [];
        incoming.on('data', (c) => chunks.push(c));
        incoming.on('end', () => resolve({ status: incoming.statusCode, headers: incoming.headers, body: Buffer.concat(chunks).toString('utf8') }));
      }).on('error', reject);
    });
    const element = await getScript('/scripts/fabric-calendar.js');
    assert.strictEqual(element.status, 200);
    assert.ok(element.body.includes("customElements.define('fabric-calendar'"));
    assert.ok(!/immutable/.test(element.headers['cache-control'] || ''), 'an unversioned script revalidates');
    const versioned = await getScript(/<script src="(\/scripts\/fabric-calendar\.js\?v=[0-9a-f]{12})"/.exec(res.body)[1]);
    assert.strictEqual(versioned.status, 200);
    assert.strictEqual(versioned.body, element.body);
    assert.strictEqual(versioned.headers['cache-control'], 'public, max-age=31536000, immutable', 'the page’s versioned URL is kept for good');
    const outdated = await getScript('/scripts/fabric-calendar.js?v=000000000000');
    assert.ok(!/immutable/.test(outdated.headers['cache-control'] || ''), 'an older build’s URL revalidates');
    assert.ok(res.body.includes('<a href="/events">EVENTS</a>'));
    const header = res.body.slice(res.body.indexOf('id="site-header"'), res.body.indexOf('</header>'));
    assert.ok(header.includes('<a href="/operations/PERMAFLEET">PERMAFLEET</a>'), 'links straight to PERMAFLEET');
    assert.ok(!header.includes('OPERATIONS'), 'no OPERATIONS link in the header');
    assert.ok(header.indexOf('EVENTS') < header.indexOf('RESOURCES') && header.indexOf('RESOURCES') < header.indexOf('>PERMAFLEET<'), 'PERMAFLEET is the rightmost link');
    assert.ok(!header.includes('PERMAFLEET PROTECTORATE'), 'alliance line moved out of the header');
    const alliances = res.body.match(/<footer>[\s\S]*?<\/footer>/g).filter((f) => f.includes('THE <a href="/operations/PERMAFLEET">PERMAFLEET PROTECTORATE</a>'));
    assert.ok(alliances.length >= 6, 'alliance line in every page footer');
    const home = res.body.slice(res.body.indexOf('id="home-page"'), res.body.indexOf('<footer', res.body.indexOf('id="home-page"')));
    assert.ok(!home.includes('Join the Squad'), 'join link only in the footer');
    assert.strictEqual(res.body.split('id="site-header"').length, 2, 'one shared header');
    assert.ok(res.body.indexOf('id="site-header"') < res.body.indexOf('<main'), 'header precedes every page');
    assert.ok(!res.body.includes('page-back"><a href="/">'), 'no redundant Home crumbs');
    assert.ok(!/dossier/i.test(res.body), 'dossier removed');
    assert.ok(!res.body.includes('relay.goon.vc') && !/>Monitor</i.test(res.body), 'no Monitor link yet');
  });

  it('reports the bot invite as unavailable without a Discord bot token', async function () {
    const res = await fetchJson('/services/discord/invite');
    assert.strictEqual(res.status, 503);
  });

  it('serves the Market page to browsers and its catalog to JSON clients', async function () {
    const json = await fetchJson('/services/market');
    assert.strictEqual(json.status, 200);
    assert.ok(Array.isArray(json.json.listings));
    assert.strictEqual(json.json.rate.source, 'mempool.space');
    const html = await fetchJson('/services/market', { headers: { Accept: 'text/html' } });
    assert.strictEqual(html.status, 200);
    assert.ok(html.body.includes('id="market-page"'));
    const nav = /<p class="site-nav">([\s\S]*?)<\/p>/.exec(html.body)[1];
    assert.ok(!nav.includes('/services/market'), 'not in the site header');
    const resources = html.body.slice(html.body.indexOf('id="resources-page"'), html.body.indexOf('</main>', html.body.indexOf('id="resources-page"')));
    assert.ok(resources.includes('<a href="/services/market">Market</a>'), 'listed in resources');
    const mine = await fetchJson('/services/market/mine');
    assert.strictEqual(mine.status, 401);
  });

  it('hides subscription tiers without a Discord bot token', async function () {
    const res = await fetchJson('/services/discord/subscriptions');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(res.json.tiers, []);
    assert.strictEqual(res.json.stale, true);
    const home = await fetchJson('/', { headers: { Accept: 'text/html' } });
    assert.strictEqual(typeof home.json, 'string');
    assert.ok(home.json.includes('id="home-subscriptions" class="home-subscriptions" hidden'), 'subscriptions start hidden');
    assert.ok(home.json.includes("fetch('/services/discord/subscriptions'"), 'home page loads tiers');
  });

  it('reports events as unavailable without a Discord bot token', async function () {
    const res = await fetchJson('/services/events');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(res.json.events, []);
    assert.strictEqual(res.json.stale, true);
    assert.ok(/token/i.test(res.json.error));
  });

  it('reports member login capabilities', async function () {
    const res = await fetchJson('/services/members');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(res.json, { discord: false, passport: true, review: false });
    const session = await fetchJson('/services/members/session');
    assert.strictEqual(session.status, 401);
    assert.ok(Number.isFinite(site.members.settings.sessionTtlMs) && site.members.settings.sessionTtlMs > 0);
  });

  it('never sends POST /sessions to the Hub', async function () {
    const res = await fetchJson('/sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://127.0.0.1:' + sitePort,
        Accept: 'application/json'
      },
      body: JSON.stringify({ origin: 'http://127.0.0.1:' + sitePort })
    });
    assert.notStrictEqual(res.status, 200);
    assert.ok(!String(res.body).includes('sessionId'), 'a Hub session could never sign anyone in here');
  });

  it('does not mount /services/star-citizen', async function () {
    const res = await fetchJson('/services/star-citizen');
    assert.notStrictEqual(res.status, 200);
    const blob = JSON.stringify(res.json) + res.body;
    assert.ok(!/signed ingest/i.test(blob));
  });
});

describe('goon.vc page paths', function () {
  this.timeout(30000);

  const fs = require('fs');
  const os = require('os');
  const path = require('path');

  let root;
  let site;
  let port;

  before(async function () {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'goonvc-paths-'));
    const assets = path.join(root, 'assets');
    // Leftover directories named like pages, as on a server that once shipped them.
    fs.mkdirSync(path.join(assets, 'drills'), { recursive: true });
    fs.mkdirSync(path.join(assets, 'tournaments'));
    fs.mkdirSync(path.join(assets, 'leagues'));
    fs.mkdirSync(path.join(assets, 'clips'));
    fs.copyFileSync(path.join(__dirname, '../assets/index.html'), path.join(assets, 'index.html'));
    const tokenless = { resolveToken: () => ({ token: null, source: null }) };
    const free = await new Promise((resolve, reject) => {
      const probe = require('net').createServer();
      probe.listen(0, '127.0.0.1', () => {
        const { port: open } = probe.address();
        probe.close((err) => (err ? reject(err) : resolve(open)));
      });
      probe.on('error', reject);
    });
    site = new GoonVC({
      assets,
      hub: { origin: 'http://127.0.0.1:9' },
      http: { port: free, interface: '127.0.0.1', hostname: '127.0.0.1' },
      storePath: path.join(root, 'site'),
      members: { path: path.join(root, 'members') },
      events: Object.assign({ path: path.join(root, 'events') }, tokenless),
      operations: { path: path.join(root, 'operations'), gateway: false },
      community: { path: path.join(root, 'community') },
      presence: { path: path.join(root, 'presence'), tickMs: 0, gateway: false },
      tournaments: { path: path.join(root, 'tournaments') },
      leagues: { path: path.join(root, 'leagues') },
      leaderboard: Object.assign({ path: path.join(root, 'leaderboard'), refreshOnStart: false }, tokenless),
      activity: { path: path.join(root, 'activity'), sync: false },
      checkins: { path: path.join(root, 'checkins') },
      welcome: { path: path.join(root, 'welcome') },
      hangars: { path: path.join(root, 'hangars') },
      hangar: { path: path.join(root, 'hangar') },
      clips: { path: path.join(root, 'clips'), poll: false },
      fabric: { path: path.join(root, 'fabric') },
      alliance: { path: path.join(root, 'alliance') },
      market: { path: path.join(root, 'market'), sync: false, rateUrl: null },
      schedule: { path: path.join(root, 'schedule'), tick: false },
      bounties: { path: path.join(root, 'bounties') },
      listen: true
    });
    await site.start();
    port = site.http.settings.port;
  });

  after(async function () {
    if (site) await site.stop();
    fs.rmSync(root, { recursive: true, force: true });
  });

  function get (pathname) {
    return new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port, path: pathname, headers: { Accept: 'text/html' } }, (res) => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location }));
      }).on('error', reject);
    });
  }

  it('serves a page even when assets has a directory of the same name', async function () {
    for (const pathname of ['/drills', '/drills/melee-rotation', '/resources/breakdown-tool', '/resources/pdc-dashboard', '/resources/navigator', '/tournaments', '/leagues', '/clips', '/resources/1v1-leaderboard']) {
      assert.deepStrictEqual(await get(pathname), { status: 200, location: undefined }, pathname);
    }
  });

  it('sends trailing-slash page URLs to the canonical path once', async function () {
    assert.deepStrictEqual(await get('/drills/'), { status: 301, location: '/drills' });
    assert.deepStrictEqual(await get('/drills/melee-rotation/'), { status: 301, location: '/drills/melee-rotation' });
    assert.deepStrictEqual(await get('/tournaments//?from=discord'), { status: 301, location: '/tournaments?from=discord' });
    assert.deepStrictEqual(await get('/tournaments/saturday-1v1/2026-10-17/'), { status: 301, location: '/tournaments/saturday-1v1/2026-10-17' });
    assert.deepStrictEqual(await get('/operations/PERMAFLEET/squadrons/'), { status: 301, location: '/operations/PERMAFLEET/squadrons' });
    assert.deepStrictEqual(await get('/operations/PERMAFLEET/onboarding/'), { status: 301, location: '/operations/PERMAFLEET/onboarding' });
    assert.deepStrictEqual(await get('/operations/PERMAFLEET/how-we-operate/'), { status: 301, location: '/operations/PERMAFLEET/how-we-operate' });
    assert.deepStrictEqual(await get('/leagues/'), { status: 301, location: '/leagues' });
    assert.deepStrictEqual(await get('/leagues/gladius-ladder/?season=2'), { status: 301, location: '/leagues/gladius-ladder?season=2' });
    assert.deepStrictEqual(await get('/clips/'), { status: 301, location: '/clips' });
    assert.deepStrictEqual(await get('/clips/timeline/'), { status: 301, location: '/clips/timeline' });
    assert.deepStrictEqual(await get('/clips/projects/abc123/'), { status: 301, location: '/clips/projects/abc123' });
    assert.deepStrictEqual(await get('/federations/'), { status: 301, location: '/federations' });
    assert.deepStrictEqual(await get('/federations/0123456789ab/'), { status: 301, location: '/federations/0123456789ab' });
  });

  it('keeps the configured redirects', async function () {
    assert.deepStrictEqual(await get('/permafleet/'), { status: 302, location: '/operations/PERMAFLEET' });
    assert.deepStrictEqual(await get('/idlerpg/'), { status: 302, location: '/services/idlerpg' });
    assert.deepStrictEqual(await get('/drills/melee-rotation-drill.html'), { status: 302, location: '/drills/melee-rotation' });
  });
});
