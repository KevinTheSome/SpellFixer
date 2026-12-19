# Spelling backend (Bun + Postgres)

## Setup

Postgres must be running first (docker or local):

```sh
docker compose up db        # from the repo root, or run your own Postgres
cd backend
bun install
bun src/index.ts
```

## Environment

| Var | Required | Default | Notes |
| --- | -------- | ------- | ----- |
| `DATABASE_URL` | no | `postgres://app:app@localhost:5432/app` | compose sets `postgres://app:app@db:5432/app` |
| `PORT` / `CONTENT_DIR` | no | `3000` / `../content` | Pack changes take effect after restart. |
| `TRUSTED_PROXY_IP` | no | unset | One immediate proxy IP address; see [public deployment](../README.md#protect-a-public-deployment). |

## API limits

The API uses in-memory token buckets. Capacity is the allowed burst, and tokens
refill continuously at the listed rate. All routes except `/health` and CORS
preflights share the API budgets; route and account limits apply in addition.
Authenticated limits are shared across sessions of the same account.

| Scope | Capacity | Refill |
| --- | ---: | ---: |
| All API traffic, per client IP | 300 | 20/sec |
| All API traffic, per process | 600 | 80/sec |
| Login, per IP | 10 | 5/min |
| Registration, per IP / per process | 30 / 40 | 1/min / 6/min |
| Spelling suggestions, per IP / per process | 10 / 20 | 20/min / 120/min |
| Leaderboard, per IP | 15 | 30/min |
| Learning uploads, per account | 20 | 30/min |
| Statistics, activity and learning reads, per account | 30 | 60/min |
| Word modifications, per account | 30 | 30/min |
| Account and account-data deletion, per account | 5 | 2/min |

Learning uploads cost one token plus one per 100 items, counting tests twice.
Buckets share a cap of 50,000 entries. The API removes fully refilled entries
every five seconds, so idle entries expire within about 30 minutes. When the
cap is reached, new keys wait for space. Counters are lost on restart and do
not coordinate across replicas.

`429 Too Many Requests` includes `Retry-After` in seconds. Resource contention
can return `503 Service Unavailable` with the same header. Respect that delay
before retrying. Ordinary request bodies are capped at 16 KiB, and learning
uploads at 2 MiB. The server rejects oversized bodies with `413`; clients with
large histories should send batches, using answer IDs in test results.

The server allows 16 concurrent database-backed reads and eight other
database-backed requests, with at most four password operations, four
learning uploads and two spelling lookups in flight. It uses up to eight
database connections, with an eight-second statement timeout and a two-second
lock timeout. JSON reads have a ten-second deadline; idle HTTP connections are
closed after 15 seconds.

## Docker persistence

`docker-compose.yml` mounts `pgdata:/var/lib/postgresql/data` on the `db`
service, so Postgres data survives `down`, `up --build`, and image rebuilds.
Only `docker compose down -v` deletes it (that destroys the volume by design).

## Tests

```sh
bun test            # unit tests, no network calls
bunx tsc --noEmit   # typecheck
```
