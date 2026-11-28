# BookIt

BookIt is a slot booking REST API built with NestJS, TypeScript, Sequelize, PostgreSQL, and Luxon. Hosts define their IANA timezone, slot duration, and recurring weekly availability windows; guests can query available UTC slots for any calendar date, book exact slots safely under concurrent requests, and cancel bookings to release slots back into availability.

## Tech Stack

- **Framework**: NestJS 11 + TypeScript (strict validation via `class-validator` and `class-transformer`)
- **Database & ORM**: PostgreSQL 17 with `sequelize`, `sequelize-typescript`, `@nestjs/sequelize`, and `sequelize-cli`
- **Date & Time**: Luxon (`IANAZone` validation, timezone-aware slot generation, DST transitions, UTC conversion)
- **Containerization & Testing**: Docker, Docker Compose, Jest, Supertest

### Why PostgreSQL

PostgreSQL supports partial unique indexes, which lets BookIt enforce `UNIQUE (host_id, start_at) WHERE status = 'confirmed'` directly in the database. That single constraint prevents double bookings under concurrent requests without distributed locks, works across multiple app instances, preserves cancelled rows for audit history, and pairs cleanly with ACID transactions and versioned migrations.

## How to Run

### 1. Run the full stack with Docker Compose

Copy the example environment file and start the containers:

```bash
cp .env.example .env
docker compose up --build
```

- The `app` service waits for `postgres` to pass its healthcheck, runs Sequelize migrations (`sequelize-cli db:migrate`), and starts the NestJS server on `http://localhost:3000`.
- Inside the Compose network, `app` connects to `postgres:5432`.

### 2. Local development workflow

Start only PostgreSQL in Docker, run migrations, and start NestJS in watch mode:

```bash
cp .env.example .env
# If another local Postgres is using 5432, set POSTGRES_PORT=5433 in .env
docker compose up -d postgres
npm run migrate
npm run start:dev
```

## How to Test

- **Unit tests** (pure slot calculation, validation, and mocked service tests — no database required):

  ```bash
  npm test
  ```

- **End-to-end concurrency & integration tests** (requires PostgreSQL running with migrations applied and `uniq_confirmed_slot` index created):

  ```bash
  npm run test:e2e
  ```

  `test/bookings.e2e-spec.ts` runs against real PostgreSQL (`--runInBand`) and fires 10 concurrent `POST /bookings` requests with `Promise.all` to verify only 1 succeeds (`201`) and 9 return `409 SLOT_TAKEN`.

## API Reference

| Method | Path | Description | Success | Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/` | Health / hello endpoint | `200` | — |
| `POST` | `/hosts` | Create a host with timezone, slot size, and weekly windows | `201` | `VALIDATION_ERROR`, `INVALID_WORKING_HOURS`, `BAD_REQUEST` |
| `GET` | `/hosts/:id` | Fetch a host by UUID | `200` | `BAD_REQUEST`, `HOST_NOT_FOUND` |
| `GET` | `/hosts/:id/slots?date=YYYY-MM-DD` | List available future UTC slot start times for a local calendar date | `200` | `BAD_REQUEST`, `VALIDATION_ERROR`, `HOST_NOT_FOUND` |
| `POST` | `/bookings` | Book a specific UTC slot for a guest | `201` | `VALIDATION_ERROR`, `PAST_SLOT`, `INVALID_SLOT`, `HOST_NOT_FOUND`, `SLOT_TAKEN`, `BAD_REQUEST` |
| `POST` | `/bookings/:id/cancel` | Cancel a booking (idempotent) | `200` | `BAD_REQUEST`, `BOOKING_NOT_FOUND` |
| `GET` | `/bookings?hostId=<uuid>&status=<status>` | List a host's bookings ordered by `startAt` ascending | `200` | `VALIDATION_ERROR`, `HOST_NOT_FOUND` |

## Error Format

All errors are formatted by `AllExceptionsFilter` into a consistent JSON shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": ["timezone must be a valid IANA timezone, e.g. Asia/Kolkata"]
  }
}
```

`"details"` (`string[]`) is included only when DTO validation fails (`VALIDATION_ERROR`).

| Code | HTTP Status | Meaning |
| :--- | :--- | :--- |
| `VALIDATION_ERROR` | `400` | Request body or query failed `ValidationPipe` (`details` included) |
| `INVALID_WORKING_HOURS` | `400` | Window `end <= start`, shorter than `slotMinutes`, or overlapping windows |
| `PAST_SLOT` | `400` | Requested booking `start` is in the past or equal to current time |
| `INVALID_SLOT` | `400` | Requested `start` does not match any generated slot start for the host |
| `BAD_REQUEST` | `400` | Malformed UUID parameter or malformed JSON request body |
| `HOST_NOT_FOUND` | `404` | Host UUID does not exist |
| `BOOKING_NOT_FOUND` | `404` | Booking UUID does not exist |
| `NOT_FOUND` | `404` | Unknown route |
| `SLOT_TAKEN` | `409` | Slot already has a `confirmed` booking |
| `CONFLICT` | `409` | Generic HTTP 409 conflict |
| `CLIENT_ERROR` | `4xx` | Any other 4xx HTTP error |
| `INTERNAL_ERROR` | `500` | Unexpected server error (real error logged internally, never leaked) |

## Use Cases (UC1 – UC5)

> Note: Replace `2026-12-07` in the examples below with a **future Monday** relative to your current clock so slots are not rejected as past.

### UC1: Create host Priya and list Monday slots

Priya works `Asia/Kolkata`, Monday–Friday `10:00–13:00` with `30`-minute slots:

```bash
HOST_ID=$(curl -s -X POST http://localhost:3000/hosts \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Priya",
    "timezone": "Asia/Kolkata",
    "slotMinutes": 30,
    "weeklyHours": [
      { "day": 1, "start": "10:00", "end": "13:00" },
      { "day": 2, "start": "10:00", "end": "13:00" },
      { "day": 3, "start": "10:00", "end": "13:00" },
      { "day": 4, "start": "10:00", "end": "13:00" },
      { "day": 5, "start": "10:00", "end": "13:00" }
    ]
  }' | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.id);")

curl -s "http://localhost:3000/hosts/$HOST_ID/slots?date=2026-12-07"
```

Expected: `200 OK` with 6 UTC slots from `2026-12-07T04:30:00Z` to `2026-12-07T07:00:00Z`.

### UC2: Rahul books Monday 10:00 IST (`04:30Z`)

```bash
BOOKING_ID=$(curl -s -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d "{
    \"hostId\": \"$HOST_ID\",
    \"start\": \"2026-12-07T04:30:00Z\",
    \"guest\": { \"name\": \"Rahul\", \"email\": \"rahul@example.com\" }
  }" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.id);")

curl -s "http://localhost:3000/hosts/$HOST_ID/slots?date=2026-12-07"
```

Expected: `POST /bookings` returns `201 Created` (`status: "confirmed"`), and `GET /slots` now returns 5 slots without `2026-12-07T04:30:00Z`.

### UC3: Concurrent bookings for the same slot

Two simultaneous requests race for `2026-12-07T05:00:00Z`:

```bash
curl -i -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"2026-12-07T05:00:00Z\",\"guest\":{\"name\":\"A\",\"email\":\"a@example.com\"}}" &
curl -i -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"2026-12-07T05:00:00Z\",\"guest\":{\"name\":\"B\",\"email\":\"b@example.com\"}}" &
wait
```

Expected: one returns `201 Created` and the other returns `409 Conflict` with `"code": "SLOT_TAKEN"`. See `test/bookings.e2e-spec.ts` for the automated test firing 10 concurrent requests with `Promise.all`.

### UC4: Invalid and past slot rejections

```bash
# 10:10 IST (off-grid slot) -> 400 INVALID_SLOT
curl -i -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"2026-12-07T04:40:00Z\",\"guest\":{\"name\":\"Guest\",\"email\":\"g@example.com\"}}"

# Past slot -> 400 PAST_SLOT
curl -i -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"2020-01-06T04:30:00Z\",\"guest\":{\"name\":\"Guest\",\"email\":\"g@example.com\"}}"

# 13:00 IST (window end, not a start) -> 400 INVALID_SLOT
curl -i -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"2026-12-07T07:30:00Z\",\"guest\":{\"name\":\"Guest\",\"email\":\"g@example.com\"}}"
```

Expected: all three return `400 Bad Request` with `INVALID_SLOT` or `PAST_SLOT`.

### UC5: Rahul cancels and frees the slot

```bash
curl -i -X POST "http://localhost:3000/bookings/$BOOKING_ID/cancel"
curl -s "http://localhost:3000/hosts/$HOST_ID/slots?date=2026-12-07"
```

Expected: `POST /cancel` returns `200 OK` with `"status": "cancelled"`, and `2026-12-07T04:30:00Z` reappears in `GET /slots`.

## How Double Booking Is Prevented

- **Database partial unique index**: PostgreSQL enforces `uniq_confirmed_slot` on `bookings (host_id, start_at) WHERE status = 'confirmed'`.
- **Insert-first instead of check-then-insert**: Checking with `SELECT` before `INSERT` has a race window where two concurrent requests both observe the slot as free and both insert. Instead, `BookingsService.create` inserts directly and catches Sequelize's `UniqueConstraintError`, mapping it to `409 SLOT_TAKEN`.
- **Cancellation preserves history**: `POST /bookings/:id/cancel` runs an atomic `UPDATE ... WHERE id = :id AND status = 'confirmed'`, flipping `status` to `'cancelled'`. Because `uniq_confirmed_slot` only indexes `'confirmed'` rows, the slot immediately becomes bookable again without deleting rows.
- **Horizontally scalable**: Because the database enforces uniqueness atomically, double-booking protection holds even across multiple NestJS app instances.

## How Timezones Are Handled

- Hosts store local wall-clock windows (`"10:00"` to `"13:00"`) alongside an IANA timezone name (validated via Luxon `IANAZone.isValidZone`, e.g. `"Asia/Kolkata"` or `"America/New_York"`).
- `generateSlots` interprets the requested `YYYY-MM-DD` calendar date in the host's timezone using Luxon, steps through each matching weekday window, and converts each slot start to UTC (`toUTC().toISO({ suppressMilliseconds: true })`).
- Database timestamps (`start_at`, `end_at`) are stored as PostgreSQL `timestamp with time zone` (`timestamptz`), and DST shifts are handled automatically by the IANA zone database rather than fixed offsets.

## Assumptions

- Slot outputs and booking `start` inputs are UTC ISO 8601 timestamps (with `start` required to end in `Z` and have zero milliseconds).
- Past slots (`start <= now`) are hidden from `GET /hosts/:id/slots` and rejected on `POST /bookings` with `PAST_SLOT`.
- Weekday numbering follows ISO 8601 (`1` = Monday through `7` = Sunday).
- Working hours repeat identically every week (`weeklyHours`), and trailing partial windows smaller than `slotMinutes` are dropped.
- `POST /bookings/:id/cancel` is idempotent: cancelling an already cancelled booking returns `200 OK` with the booking unchanged.
- Bookings must match an exact generated slot start time (`endAt` is computed as `startAt + host.slotMinutes`).

## What I'd Improve With More Time

- Host authentication & authorization (JWT / API keys)
- Date-range availability endpoint (e.g. `GET /hosts/:id/slots?from=...&to=...`)
- Per-date overrides, blocked days, and holidays
- Pagination (`limit` / `cursor`) on `GET /bookings`
- `Idempotency-Key` header support on `POST /bookings` for safe client retries
- Rate limiting on public booking/slot endpoints
- Email notifications / calendar invites on booking and cancellation
- Guest timezone formatting in responses/UI
- CI pipeline running lint, unit tests, and e2e tests against Postgres on every PR

## Project Structure

```text
src/
├── bookings/   # Booking model, create/cancel/list service, DTOs, and controller
├── common/     # AppException and global AllExceptionsFilter
├── config/     # Environment validation schema and Swagger setup
├── constants/  # Shared database table name constants
├── database/   # SequelizeModule PostgreSQL configuration module
├── hosts/      # Host model, IANA timezone validator, DTOs, service, and controller
└── slots/      # Pure Luxon slot engine, availability service, DTO, and controller
```
