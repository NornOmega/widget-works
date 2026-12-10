# Deploying Closer Call

The game runs as one small server on [Fly.io](https://fly.io), with a disk (a "volume") that
keeps the Daily Challenge results and the usage counts. `fly.toml` and the `Dockerfile` in this
folder hold all the settings.

## Settings

| Setting | Where | What it does |
| --- | --- | --- |
| `PUBLIC_URL` | Fly secret | The game's address, e.g. `https://closercall.com`. Used in link previews. |
| `STATS_KEY` | Fly secret | The password for the private numbers page, `/stats?key=…`. With none set, the page does not exist. |
| `DAILY_DIR`, `METRICS_DIR` | `fly.toml` | Folders on the volume for Daily results and usage counts. |

## First deploy (one time)

From this folder (`chrono/game`), with the Fly command-line tool signed in:

```sh
fly apps create closer-call                      # pick another name if taken, and put it in fly.toml
fly volumes create closer_call_data --size 1 --region iad --yes
fly secrets set STATS_KEY="$(openssl rand -hex 16)" PUBLIC_URL="https://closer-call.fly.dev"
fly deploy
```

The game is then live at `https://closer-call.fly.dev`. Fly builds the container on its own
machines, so Docker is not needed locally.

## Your own domain

```sh
fly certs add closercall.com
fly certs add www.closercall.com
fly ips list                                     # the addresses to give the domain
```

At the domain registrar, add the records that `fly certs add` prints, usually:

| Type | Name | Value |
| --- | --- | --- |
| A | `@` | the IPv4 address from `fly ips list` |
| AAAA | `@` | the IPv6 address from `fly ips list` |
| CNAME | `www` | `closer-call.fly.dev` |

Then point the previews at the new address: `fly secrets set PUBLIC_URL="https://closercall.com"`.

## Later deploys

`fly deploy` from this folder. Party games in progress are dropped during the restart (about
10 seconds), so deploy when few people are playing. Daily results and counts are kept.

## Checking on it

- `https://<address>/healthz`: rooms, players online and questions loaded.
- `https://<address>/stats?key=<STATS_KEY>`: daily players, how many come back after 1 and
  7 days, Daily completions and shares, solo runs, party games, and question reports.
- `fly logs`: the server's log.

## Why one machine

Party rooms live in the server's memory, so every player in a room must reach the same
machine. One machine handles a few thousand players at once. When that is not enough, Fly can
route each room to its own machine (`fly-replay`), and the Daily results move to a database.
