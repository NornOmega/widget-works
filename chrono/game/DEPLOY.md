# Deploying Nigh

The game runs as one small server on [Fly.io](https://fly.io), with a disk (a "volume") that
keeps the Daily Challenge results and the usage counts. `fly.toml` and the `Dockerfile` in this
folder hold all the settings.

## Settings

| Setting | Where | What it does |
| --- | --- | --- |
| `FLY_API_TOKEN` | GitHub Actions secret | An organization token from the Fly dashboard, used by the deploy workflow. |
| `STATS_KEY` | GitHub Actions secret | The password for the private numbers page, `/stats?key=…`. The workflow copies it to Fly. With none set, the page does not exist. |
| `PUBLIC_URL` | Fly secret, optional | Fixes the address used in link previews, e.g. `https://nighgame.com`. Unset, each preview uses the address it was opened at. |
| `DAILY_DIR`, `METRICS_DIR` | `fly.toml` | Folders on the volume for Daily results and usage counts. |

## Deploys

`.github/workflows/nigh-fly.yml` deploys on every push that changes `chrono/game` (on `main`
and the working branch). It runs the tests, creates the Fly app and its volume the first time,
builds the container on Fly's machines, deploys, then runs `e2e/live-check.mjs` against the
live site. A run can also be started by hand from the repository's Actions tab.

Party games in progress are dropped during a restart (about 10 seconds), so push when few people
are playing. Daily results and counts are kept.

To deploy by hand instead, from this folder with the Fly command-line tool signed in:

```sh
fly apps create nigh-game                       # pick another name if taken, and put it in fly.toml
fly volumes create nigh_data --size 1 --region iad --yes
fly secrets set STATS_KEY="<a long password>"
fly deploy --ha=false
```

## Your own domain

The workflow asks Fly for certificates for `nighgame.com` and `www.nighgame.com`. At the
domain registrar, add:

| Type | Host | Value |
| --- | --- | --- |
| ALIAS (or A/AAAA with the addresses from `fly ips list`) | `@` | `nigh-game.fly.dev` |
| CNAME | `www` | `nigh-game.fly.dev` |

The certificates are issued within a few minutes of the records taking effect.

## Checking on it

- `https://<address>/healthz`: rooms, players online and questions loaded.
- `https://<address>/stats?key=<STATS_KEY>`: daily players, how many come back after 1 and
  7 days, Daily completions and shares, solo runs, party games, and question reports.
- `fly logs`: the server's log.

## Why one machine

Party rooms live in the server's memory, so every player in a room must reach the same
machine. One machine handles a few thousand players at once. When that is not enough, Fly can
route each room to its own machine (`fly-replay`), and the Daily results move to a database.
