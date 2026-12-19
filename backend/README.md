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
| `PORT` / `CONTENT_DIR` | no | `3000` / `../content` | — |

## Docker persistence

`docker-compose.yml` mounts `pgdata:/var/lib/postgresql/data` on the `db`
service, so Postgres data survives `down`, `up --build`, and image rebuilds.
Only `docker compose down -v` deletes it (that destroys the volume by design).

## Tests

```sh
bun test            # unit tests, no network calls
bunx tsc --noEmit   # typecheck
```
