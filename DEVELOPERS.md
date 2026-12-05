# `goon.vc` Developers

Public site for an organization on the Fabric network. A fork defaults to an
**org hub**: this process serves the site, listens as a Fabric node, coordinates
WebRTC for that site, and casts its org's vote in the PERMAFLEET alliance (the
officers in `contracts/alliance.json`).

**PERMAFLEET Public** is the current `goon.vc` host: the HTML site, with Hub
API paths proxied to `hub.fabric.pub`, and a Fabric peer that only dials out.
Set `GOON_MODE=public`. [`DEPLOY.md`](DEPLOY.md) is that host's runbook.
[`deploy/env.example`](deploy/env.example) already sets it.

This tree does not tail `Game.log` and it is not LiveRelay. GoonCitizen
(G00N SQUAD, PERMAFLEET, and any other org that wants a LiveRelay + Fabric
Peer for the game) is the sibling repo:
[star-citizen-live `DEVELOPERS.md`](https://github.com/GoonCitizen/star-citizen-live/blob/feature/rsi/DEVELOPERS.md)
([`docs/APPLICATION.md`](https://github.com/GoonCitizen/star-citizen-live/blob/feature/rsi/docs/APPLICATION.md)).
The generic Hub UI and Beacon stay on **hub.fabric.pub**. Topology:
[`PLAN.md`](PLAN.md).

The Node process is an `@fabric/http` server:

- **HTML** — `types/GoonSPA.js` and `components/` compiled to
  `assets/index.html` and `assets/scripts/` (`npm run build`); edit the
  components, never the build output
- **Org hub** — a listening Fabric peer, WebRTC signaling on this origin, and
  one alliance seat (`functions/runMode.js`)
- **Hub APIs** — in PERMAFLEET Public, `functions/hubApiProxy.js` forwards
  `/delegations`, `/services/delegation/mailbox`, and `/services/rpc` to
  `FABRIC_HUB_ORIGIN` (default `https://hub.fabric.pub`)

---

## For other organizations

Fork it. Run it on your host. Your install is your org's multi-sig seat and
the WebRTC coordinator for the site you serve. You do not need G00N's keys.

The software is **MIT**. Keep the copyright notice.

### Minimum path

```bash
git clone https://github.com/GoonCitizen/goon.vc.git
cd goon.vc
nvm use                 # Node.js 26.13.0 — see .nvmrc
npm i --allow-git=all
cp deploy/env.example .env
# Org hub: delete GOON_MODE=public, or set GOON_MODE=org.
# Then set the roster symbol this install speaks for, and a key you can back up.
# GOON_ORG=TRDE
# GOON_FABRIC_XPRV=
npm run build
npm test
npm start               # loopback :8080; Fabric listen :7777
```

`npm start` loads `.env` (`node --env-file-if-exists=.env`). `.env` is
gitignored. With no `.env` and no `GOON_MODE`, the process is an org hub.

On start the log prints the mode, whether Fabric is listening, `GOON_ORG`,
WebRTC, and the node pubkey. The same pubkey is `GET /services/fabric`.
Back up `stores/fabric`: an empty `GOON_FABRIC_XPRV` generates a key there
once. That key is the multi-sig seat.

If `:7777` is already taken (a Hub on the same machine), set `FABRIC_PORT`
to a free port. The listen address is `FABRIC_INTERFACE` (default
`0.0.0.0` in org mode). HTTP stays on `127.0.0.1`.

### What you operate

- **Fabric node.** The peer listens and dials `GOON_FABRIC_PEERS` (default
  `hub.fabric.pub:7777,relay.goon.vc:7777`). Discord chat relay is separate
  and still needs `GOON_FABRIC_GROUP`.
- **WebRTC coordinator.** Browsers on your origin register here. A signal
  goes only to the socket that registered the other peer. This process does
  not proxy `/services/rpc` to `hub.fabric.pub` unless `GOON_HUB_PROXY=1`.
- **One vote in the public federation.** Officers of `GOON_ORG` still sign
  in and vote (or use `/vote`). When enough of them agree, this node signs
  the alliance frame with its Fabric key and posts it to
  `GOON_FEDERATION_ORIGIN` (default `https://goon.vc`) at
  `POST /services/alliance/messages`, and publishes it on the peer.

The public site counts that vote once your org's `pubkey` in its
`contracts/alliance.json` is this node's key (the compressed pubkey from
`GET /services/fabric`), listed beside the same `officers`. Until then the
public site refuses the frame and this process logs the refusal. Other orgs
stay on the public site's keys. Do not commit a seed or that `.env`.

### Feature flags

`GOON_MODE` picks the defaults. Each flag overrides them (`1` / `0`).

| | org (default) | PERMAFLEET Public |
|---|---|---|
| `GOON_FABRIC_NODE` | on | off |
| `GOON_WEBRTC` | on | off |
| `GOON_FEDERATIONS` | on | off |
| `GOON_VOTES` | on | off |
| `GOON_HUB_PROXY` | off | on |

Site features already have their own switches (`GOON_MARKET=0`,
`GOON_CLIPS=0`, and the rest in `settings/local.js`). Org mode leaves them on.

### nginx

Put TLS in front of the loopback HTTP port. Do not proxy Fabric `:7777`;
open `7777/tcp` on the firewall to `FABRIC_INTERFACE`. Do not publish the
Node port or any Bitcoin RPC port.

[`deploy/nginx-relay.example.conf`](deploy/nginx-relay.example.conf) is the
front for this process (WebSocket upgrade, `Host`, `X-Forwarded-Proto`,
`X-Forwarded-For` set to the client, long read timeout for signaling).
Replace `server_name` with your hostname. Caddy's `reverse_proxy` already
upgrades WebSockets; see [`deploy/Caddyfile`](deploy/Caddyfile).

```bash
sudo cp deploy/nginx-relay.example.conf /etc/nginx/sites-available/goon.vc
sudo ln -sf /etc/nginx/sites-available/goon.vc /etc/nginx/sites-enabled/
# edit server_name, certificates, and the listen port if FABRIC_HUB_PORT moved
sudo nginx -t && sudo systemctl reload nginx
# org hub only: allow Fabric from the internet
sudo ufw allow 7777/tcp
```

---

## PERMAFLEET Public

The production host copies [`deploy/env.example`](deploy/env.example), which
sets `GOON_MODE=public`, and follows [`DEPLOY.md`](DEPLOY.md). That mode
does not listen on `:7777`. Hub API paths are proxied. Alliance seats that
have no `pubkey` are still derived and signed here.

```bash
nvm use           # 26.13.0
npm i --allow-git=all
npm run link:http # sibling ~/fabric-http, when you are working against it
npm run build
npm test
npm start         # loopback :8080 behind Caddy or nginx
```

CI (`.github/workflows/test.yml`) runs `npm test` twice: on the commits
`package-lock.json` records (required, and checks `npm run build` leaves
`assets/` unchanged), and on the current tip of every Fabric branch pin
(advisory, and weekly), so upstream drift shows up before the next
`npm run report:install`. Suites that load a sibling `../doorman` or
`../fabric-clean` run there against the installed copies
(`FABRIC_DOORMAN`, `FABRIC_CORE`).
