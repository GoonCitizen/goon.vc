# goon.vc master plan
1. keep `goon.vc` a simple HTML website (this repository)
2. `relay.goon.vc` provides the GoonCitizen application hub (`star-citizen-live`)
3. `hub.fabric.pub` provides the generic Fabric hub (contract registry)
4. extend `goon.vc` to include an HTTP API servicing GoonCitizen

`goon.vc` is the site. **PERMAFLEET Public** (`GOON_MODE=public`, which
[`deploy/env.example`](deploy/env.example) sets) serves the GoonSPA and
forwards the Hub API paths linked signers need (`/delegations`,
`/services/delegation/mailbox`, `/services/rpc`) so the browser origin stays
`https://goon.vc`. The Fabric peer only dials out.

An **org hub** (unset `GOON_MODE`, or `GOON_MODE=org`) is the same process
for one alliance org: it listens as a Fabric node, coordinates WebRTC for
its site, and signs that org's vote in the public federation. See
[`DEVELOPERS.md`](DEVELOPERS.md).

Do not add LiveRelay or sidechain sync here. Public mode does not listen.
GoonCitizen game-state patches belong on Hub / `relay.goon.vc`. Sidechain
allow-prefix `'/'` is a wildcard in `@fabric/core` — never allow it.

Developers for **this** site: [`DEVELOPERS.md`](DEVELOPERS.md). Developers for
the GoonCitizen application (relay.goon.vc): sibling
[star-citizen-live `DEVELOPERS.md`](https://github.com/GoonCitizen/star-citizen-live/blob/feature/rsi/DEVELOPERS.md).
