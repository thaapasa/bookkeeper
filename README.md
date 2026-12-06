# Kukkaro (bookkeeper)

A personal expense tracking web application for managing income, expenses, and transfers between users in a shared household. Built with TypeScript, React, and PostgreSQL.

## Quick Start

```bash
# Install tools (Bun, Node, jq, claudelint, PostgreSQL client tools, rsync,
# dekit) and dependencies
mise install

# Create .env file (see Settings section below)

# Start the dev database, the server and the client dev server in dekit
mise start

# Add example data (optional, the db/seed task in dekit)
bun seed
```

The client runs at http://localhost:10110. It sends the `/api` requests to the
server at port 10100, and the dev database listens at port 10132.

## Development

### Settings

Setup autorebase on `git`:

```sh
git config --global pull.rebase true
```

Old settings, used only for current repository:

```sh
git config branch.autosetuprebase always
git config branch.master.rebase true
```

The project uses [mise](https://mise.jdx.dev/) to install its tools, as listed in
`mise.toml`. `mise install` installs the tools and then runs `bun install`.

### Local development tasks

Run `mise start` to start the local development tasks in
[dekit](https://dekit.run), a process manager with a terminal UI. mise installs
dekit, and `dekit.yaml` lists its tasks. dekit first starts the local database
with `docker compose up --detach --wait`, and then the server (`bun server`,
which also runs the migrations) and the Vite dev server (`bun ui`). The database
container is not tied to dekit, so it keeps running after you quit; stop it with
`bun dev-db-stop`. The other tasks start only when you ask for them:

- `check/`: lint with `--fix` (also formats the code), typecheck, claudelint,
  the cyclic import check, the unit tests, all tests (starts the server first,
  since the integration tests need it) and a watch mode for the unit tests
- `db/`: migrate, rollback, seed, example data, demo data, dump the schema
  and drop the database
- `prod/`: copy the prod database or the prod images to local
- `build/`: build the client or the server

In the UI, select a task and press `s` to start it, `r` to restart it or `x` to
stop it. Press `q` to quit, and then `d` to leave the tasks running in the
background. A running dekit keeps its own copy of the tasks, so after you edit
`dekit.yaml`, run `dekit reload --yes` to take the changes.

### Database

The full database schema is documented in [`docs/SCHEMA.sql`](docs/SCHEMA.sql).
You can regenerate it with `bun dump-schema`.

If you want to use a docker DB, start postgres DB with `bun dev-db`
(stop it with `bun dev-db-stop`). The compose file lives at
`docker-compose.dev.yml`.

Note for Windows: if server gives error `role "Username" does not exist`, 
log in to database (for example, with DBeaver), and create the missing role.

### Server

Create file `.env` with the following contents (adjust as required):

Local dev DB is running on port `10132` by default (if started via Docker
with `bun dev-db`).

```ini
SERVER_PORT=10100
LOG_LEVEL=info
SHOW_ERROR_CAUSE=true
SESSION_TIMEOUT=20 minutes
DB_URL=postgresql://postgres:postgres@localhost:10132/postgres
DB_SSL=false
```

Useful optional switches:

- `LOG_LEVEL` — Pino log level (`trace`/`debug`/`info`/`warn`/`error`); defaults to `info`.
- `LOG_SQL=true` — log every SQL statement executed by pg-promise.
- `DELAY=500` — artificially delay each request by N ms (useful for testing loading UX).
- `TZ=Europe/Helsinki` — server time zone. The server uses it to work out the
  current date (statistics ranges, subscription baselines), so set it to the
  users' time zone. It is not hardcoded in the code. The server logs the zone at
  startup and warns if it is UTC.

#### Monitoring (optional)

To send traces and logs to [Grafana Cloud](https://grafana.com/products/cloud/),
add the following to `.env` (values from the Grafana Cloud OTLP setup page):

```ini
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-eu-west-2.grafana.net/otlp
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20<base64>
OTEL_SERVICE_NAME=bookkeeper
OTEL_ENVIRONMENT=development

# Log shipping to Grafana Loki (find these under your Grafana Cloud Loki data source settings)
GRAFANA_LOKI_HOST=https://logs-prod-eu-west-2.grafana.net
GRAFANA_LOKI_USERNAME=123456
GRAFANA_LOKI_PASSWORD=glc_eyJ...
```

When these are omitted, the server runs without any telemetry overhead.

Setup database schema by running `bun migrate`.
Add example data by running `bun seed`.

### Demo data for screenshots

To take screenshots without your own data, run `bun demo-data` (the
`db/demo-data` task in dekit). It adds the household "Virtasen koti" with the
users `aino` and `eero`, whose password is `salasana`. Unlike `bun seed`, it
doesn't clear the database, and it leaves the other groups alone.

The first run adds the monthly bills and salaries as recurring expenses, and
purchases from the start of the month two months back up to today. When you run
it again, it adds purchases for the days since the last run. A second run on the
same day adds nothing.

The first run also adds a trip to Gran Canaria in the previous month, as the
grouping "Kanarian matka". The profile images and the grouping image are in
`assets/demo`, and every run copies them to the content directory.

Start server by running `bun server`.

### Client web app

Start development build by running `bun ui`.

### Package scripts

`bun run <target>` or just `bun <target>`:

- `server`: Start server for development use (runs `bun --watch`)
- `ui`: Start client builder for development (runs `vite`)
- `build-server`: Build production version of server under `build-server/`
- `build-client`: Build production bundle of web app under `build/`
- `start-server`: Runs the built server (used by CI integration tests)
- `migrate`: Run migrations (this is automatically run on dev-server startup)
- `migrate-make migration-name`: Create a new migration file
- `rollback`: Rollback latest migration
- `dump-schema`: Dump current DB schema to `docs/SCHEMA.sql`

### Testing

- Run `bun test` to execute tests (uses Bun's built-in test runner)
- Integration tests require the dev server to be running

### Linting

- Run `bun lint` to check for lint errors
- Run `bun format` to auto-fix formatting issues
- Run `bun lint-claude` to check the Claude Code files (`CLAUDE.md`, `.claude/`)

## Documentation

This project includes comprehensive documentation for both developers and AI agents:

### Technical Documentation

- [Architecture](./ARCHITECTURE.md) — Codebase structure, technology stack, coding patterns,
  and how expense sums and user balances are calculated
- [Design](./design/Kukkaro/README.md) — The UI design as a Brilliant project, and how it maps
  to the code
- [Hosting](./HOSTING.md) — Release workflow, running the Docker image, and the production setup
- [Archived plans / ADRs](./docs/archive/) — Historical decision records (date handling,
  state management migration, Suspense migration, UI modernization, Docker deployment)
- Active backlog: [CODE_QUALITY_FINDINGS.md](./docs/CODE_QUALITY_FINDINGS.md),
  [RESPONSE_SCHEMA_TODO.md](./docs/RESPONSE_SCHEMA_TODO.md)

### AI Agent Instructions

These files provide context for AI-assisted coding:

- [CLAUDE.md](./CLAUDE.md) — Project conventions
- [Frontend conventions](./src/client/coding-conventions.md) — Mantine 9 / React UI conventions
- [Backend conventions](./src/server/coding-conventions.md) — Express / pg-promise conventions

### Quick References

- [Credits](./CREDITS.md) — Attribution for icons and images
