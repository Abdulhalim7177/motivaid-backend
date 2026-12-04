# MotivAid API

Backend for the **MotivAid** mobile app, a voice-first, offline-capable clinical decision support app for postpartum haemorrhage (PPH). It replaces Supabase with **NestJS + PostgreSQL (Prisma)**.

It provides:

- **Accounts:** email/password sign-up and sign-in, short-lived access tokens, rotating refresh tokens (reuse of a spent token signs out that device family), password reset.
- **Offline sync:** the app keeps working on its local SQLite database and pushes queued changes when it is online (`POST /sync/push`), then pulls what changed (`GET /sync/pull`).
- **Training content:** the E-MOTIVE / 4Ts curriculum the app downloads.

## Requirements

- Node.js 22.13+ (developed on 26)
- PostgreSQL 17. For local work you need neither Docker nor a system install: `npm run db:start` runs an embedded Postgres.

## Getting started

```bash
npm install                 # also generates the Prisma client
cp .env.example .env        # then set JWT_ACCESS_SECRET: openssl rand -base64 48
npm run db:start            # local Postgres on localhost:54329 (or: docker compose up -d)
npm run db:migrate          # apply migrations
npm run db:seed             # training content
npm run start:dev           # http://localhost:3000, API docs at http://localhost:3000/docs
```

`npm run db:stop` stops the local database; its data stays in `./.pgdata`.

## Scripts

| Script | What it does |
| --- | --- |
| `start:dev` | API with reload on change |
| `build`, `start:prod` | Compile to `dist/`, run it |
| `test` | Unit tests (Vitest) |
| `test:e2e` | End-to-end tests. Each file creates and drops its own database on `TEST_DATABASE_URL` (default: the `db:start` server) |
| `lint` | oxlint |
| `db:start` / `db:stop` / `db:status` | Local embedded Postgres |
| `db:migrate` | Create/apply migrations in development |
| `db:deploy` | Apply migrations in production (a release step) |
| `db:seed` | Upsert training content |
| `db:studio` | Browse the data |

## API

| Method | Path | Auth | |
| --- | --- | --- | --- |
| GET | `/health` | public | Liveness |
| GET | `/ready` | public | Readiness (database) |
| POST | `/auth/register` | public | `{ email, password, full_name, phone?, professional_role?, facility_location? }` → `{ user, access_token, refresh_token, expires_in }` |
| POST | `/auth/login` | public | `{ email, password }` → same as register |
| POST | `/auth/refresh` | public | `{ refresh_token }` → new pair; the token sent is spent |
| POST | `/auth/logout` | public | `{ refresh_token }` → 204 |
| POST | `/auth/forgot-password` | public | `{ email }` → 202, same answer for unknown addresses |
| POST | `/auth/reset-password` | public | `{ token, password }` |
| GET | `/reset-password?token=` | public | The page reset emails link to |
| GET / PATCH | `/users/me` | bearer | Profile; role and email can't be changed here |
| GET | `/training/content?stage=` | bearer | Training content |
| GET | `/training/content/:id` | bearer | One item |
| POST | `/training/progression` | bearer | Re-evaluates the caller's training from synced progress and assessments: advances the stage, sets the completion percentage, issues certificates |
| POST | `/uploads/blood-loss` | bearer | Upload a blood-loss photo (multipart field `image`, JPEG/PNG/WebP/HEIC/AVIF, max 8 MB; the type is detected from the bytes). Returns `ref` to store in `vital_signs.blood_loss_image_uri` |
| GET | `/uploads/blood-loss/:ownerId/:file` | bearer | The photo, for its owner, an admin, or a supervisor of the owner's facility |
| GET | `/supervisor/summary` | bearer, supervisor/admin | Case counts and per-midwife workload. Supervisors see their own facility (admin-assigned `facility_id`); admins see all |
| GET | `/supervisor/cases?status=active\|closed&limit=&cursor=` | bearer, supervisor/admin | Cases in scope with midwife and patient summary, paged by `next_cursor` |
| POST | `/sync/push` | bearer | Up to 500 queued changes, a status for each |
| GET | `/sync/pull?since=` | bearer | Changed rows per table |

Bodies and rows are **snake_case**, the same shape the app stores in SQLite. Interactive docs: `/docs` (development only).

### Sync

**Push.** The body is `{ "changes": [{ "table", "op": "INSERT" | "UPDATE" | "DELETE", "record_id", "data", "client_updated_at"? }] }`. The `data` is the SQLite row as stored: 0/1 booleans, JSON as text and SQLite timestamps are all accepted. Each change answers:

- `applied`
- `skipped`: `stale` when the server has a newer `updated_at`, `duplicate`, or `not_found`
- `rejected`:
  - `invalid` (with the failing fields)
  - `forbidden` (another user's row)
  - `parent_missing` (the case isn't synced yet, so retry)
  - `invalid_reference`

**Pull.** Leave out `since` the first time, then send the previous `next_since`. Keep pulling while `has_more` is true. Incremental pulls include deleted rows (`deleted_at` set) so devices can remove them.

The server enforces these rules:

- **Ownership.** The server sets the owner of every row, whatever the app sent.
- **Children.** A child row is only accepted when its case belongs to the caller.
- **Conflicts.** Last write wins, compared on the device's `updated_at`.

Tables: `maternal_profiles`, `pph_cases`, `interventions`, `vital_signs`, `identification_checks`, `training_progress`, `training_assessments`, `training_assessments` (graded by the server on push: quizzes from `assessment_data.answers`, scenarios by replaying `assessment_data.intervention_log`; the app's `score` and `is_passed` are replaced, and an assessment that can't be graded is rejected as `invalid`), `certificates` (pull only: the server issues them), and `profiles` (update only; training stage and completion percentage are set by the server).

## Roles

Accounts are midwives when they register. There is no admin UI yet; grant a role with:

```bash
npm run user:role -- sup@example.com supervisor --facility clinic-one
npm run user:role -- nurse@example.com midwife --facility clinic-one
```

Supervision is scoped by `facility_id`, which only this command sets. It is not the free-text `facility_location` that users edit on their profile. A supervisor with no facility sees no cases.

## Configuration

See [.env.example](.env.example). Required:

- `DATABASE_URL`
- `JWT_ACCESS_SECRET` (at least 32 bytes)

In production also set:

- `NODE_ENV=production`
- `PASSWORD_RESET_URL` to the public `https://…/reset-password`
- `CORS_ORIGINS` for any web dashboard


Email: set `SMTP_URL` (`smtp://user:pass@host:587`, or `smtps://` on 465) or `RESEND_API_KEY`, plus `MAIL_FROM`. With neither, reset links are only logged in development and not sent in production.
## Deployment

The `Dockerfile` builds the API; on start the container runs `prisma migrate deploy`, then the server.

```bash
docker build -t motivaid-api .
docker run -p 3000:3000 --env-file .env.production motivaid-api
# or the whole stack locally:
docker compose --profile api up --build
```

Production checklist:

- **Postgres:** a managed instance (17), with `DATABASE_URL` pointing at it and TLS on (`?sslmode=require`).
- **Secrets:** `JWT_ACCESS_SECRET` is at least 32 random bytes (`openssl rand -hex 32`). Changing it signs everyone out.
- **HTTPS:** put the API behind a TLS-terminating proxy or load balancer. The app refuses a non-https API URL in release builds. `trust proxy` is on, so client IPs (rate limits) come from `X-Forwarded-For`.
- **URLs:** `PASSWORD_RESET_URL=https://<api-host>/reset-password`, and `CORS_ORIGINS` only if a web client needs it (the mobile app doesn't).
- **Health:** `/health` (liveness) and `/ready` (database reachable). Swagger (`/docs`) is off in production.
- **The app:** set `EXPO_PUBLIC_API_URL` in the `preview` and `production` profiles of the app's `eas.json` (currently a placeholder).

### AWS Lightsail

A setup that fits Lightsail's building blocks:

1. **Database:** a Lightsail managed database, PostgreSQL 17. Use its endpoint in `DATABASE_URL` with `?sslmode=require`. Keep it in the same region and turn off public mode.
2. **Photos:** a Lightsail bucket (S3-compatible). Create an access key for it under *Permissions*, then set `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION` (the bucket's region, e.g. `eu-west-2`), `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. Keep the bucket private: the API serves photos itself after its access check.
3. **API:** a Lightsail container service (Micro is enough to start):
   ```bash
   docker build -t motivaid-api .
   aws lightsail push-container-image --service-name motivaid-api --label api --image motivaid-api
   ```
   Then create a deployment with that image, container port `3000`, the environment variables above (plus `JWT_ACCESS_SECRET`, `PASSWORD_RESET_URL=https://<public domain>/reset-password`, `NODE_ENV=production`), and a public endpoint with health-check path `/health`. Lightsail terminates HTTPS on the service URL; attach a custom domain and certificate when you have one.
   (Alternative: a Lightsail instance running `docker compose`, with Caddy in front for HTTPS.)
4. **The app:** put the HTTPS URL in `EXPO_PUBLIC_API_URL` in the `preview` and `production` profiles of the app's `eas.json`.

CI (`.github/workflows/ci.yml`) runs the type check, lint, unit and e2e tests (against a Postgres service) and the build.

## Not done yet

- **Supervisor web dashboard.** The API (`/supervisor/*`) is in place; the web front end is not built.
- **Hosting.** Where it runs (VPS, Railway/Render, AWS…) is still to be chosen; the image is ready for any of them.
