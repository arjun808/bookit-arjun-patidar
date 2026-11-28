# BookIt
 
BookIt is a slot booking REST API built with NestJS, TypeScript, Sequelize, PostgreSQL, and Luxon. Hosts publish their IANA timezone, slot length, and recurring weekly working hours. Guests list the free slots for a day (in UTC), book an exact slot, and cancel a booking to release the slot again.
 
The main design goal is that **double booking is blocked by the database itself**, not by application code.
 
## Tech Stack
 
- **Framework**: NestJS + TypeScript, with input validation through `class-validator` and `class-transformer`
- **Database and ORM**: PostgreSQL with `sequelize`, `sequelize-typescript`, `@nestjs/sequelize`, and `sequelize-cli` (migrations)
- **Date and time**: Luxon (IANA timezone validation, timezone-aware slot generation, DST handling, UTC conversion)
- **Tooling**: Docker, Docker Compose, Jest, Supertest, Swagger (optional API docs)
### Why PostgreSQL
 
PostgreSQL supports **partial unique indexes**, so the rule "a host can have only one confirmed booking per start time" is enforced directly in the database:
 
```sql
CREATE UNIQUE INDEX uniq_confirmed_slot
  ON bookings (host_id, start_at)
  WHERE status = 'confirmed';
```
 
This single constraint prevents double booking under concurrent requests, needs no locks or queues, keeps working with multiple app instances, and keeps cancelled rows for history. MongoDB could also do something similar, but the partial index makes the guarantee simple to state and to verify.
 
## How to Run
 
### 1. Full stack with Docker Compose
 
```bash
cp .env.example .env
docker compose up --build
```
 
- The `app` service waits until `postgres` is healthy, runs the migrations (`sequelize-cli db:migrate`), and then starts the API at `http://localhost:3000`.
- Inside the Compose network, the app connects to the database at `postgres:5432`.
- Swagger docs (optional extra): `http://localhost:3000/docs`
To start from a completely clean database, run `docker compose down -v` first.
 
### 2. Local development
 
Run only the database in Docker, then run the app on your machine:
 
```bash
cp .env.example .env
# If another Postgres already uses port 5432, change the port variable in .env (for example to 5433)
docker compose up -d postgres
npm install
npm run migrate
npm run start:dev
```
 
## How to Test
 
- **Unit tests** (slot calculation, validation, and service logic; no database needed):
```bash
npm test
```
 
- **End-to-end tests** (need PostgreSQL running with migrations applied):
```bash
docker compose up -d postgres
npm run migrate
npm run test:e2e
```
 
  `test/bookings.e2e-spec.ts` runs against real PostgreSQL. It fires 10 simultaneous `POST /bookings` requests for the same slot with `Promise.all` and checks that exactly one returns `201` and nine return `409 SLOT_TAKEN`. It also covers cancel and rebook (UC5) and the invalid slot cases (UC4).
 
## API Reference
 
| Method | Path | Description | Success | Error codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/hosts` | Create a host with timezone, slot length, and weekly hours | `201` | `VALIDATION_ERROR`, `INVALID_WORKING_HOURS`, `BAD_REQUEST` |
| `GET` | `/hosts/:id` | Get a host by id | `200` | `BAD_REQUEST`, `HOST_NOT_FOUND` |
| `GET` | `/hosts/:id/slots?date=YYYY-MM-DD` | List the open future slots (UTC start times) for a calendar date in the host's timezone | `200` | `BAD_REQUEST`, `VALIDATION_ERROR`, `HOST_NOT_FOUND` |
| `POST` | `/bookings` | Book a slot | `201` | `VALIDATION_ERROR`, `PAST_SLOT`, `INVALID_SLOT`, `HOST_NOT_FOUND`, `SLOT_TAKEN`, `BAD_REQUEST` |
| `POST` | `/bookings/:id/cancel` | Cancel a booking (safe to repeat) | `200` | `BAD_REQUEST`, `BOOKING_NOT_FOUND` |
| `GET` | `/bookings?hostId=<uuid>&status=<status>` | List a host's bookings, ordered by start time (`status` is optional) | `200` | `VALIDATION_ERROR`, `HOST_NOT_FOUND` |
 
### Example request
 
```
POST /bookings
{ "hostId": "<host-id>", "start": "2026-12-07T04:30:00Z", "guest": { "name": "Rahul", "email": "rahul@example.com" } }
```
 
## Error Format
 
Every error uses the same JSON shape, produced by a global exception filter:
 
```json
{ "error": { "code": "SLOT_TAKEN", "message": "This slot is already booked." } }
```
 
Validation errors also include a `details` array with one message per problem:
 
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": ["timezone must be a valid IANA timezone, e.g. Asia/Kolkata"]
  }
}
```
 
| Code | HTTP status | Meaning |
| :--- | :--- | :--- |
| `VALIDATION_ERROR` | 400 | Body or query failed validation (`details` included) |
| `INVALID_WORKING_HOURS` | 400 | A window has end before or equal to start, is shorter than one slot, or overlaps another window on the same day |
| `PAST_SLOT` | 400 | The requested start time is in the past |
| `INVALID_SLOT` | 400 | The start time does not match a slot start for this host (for example 10:10 IST, or 13:00 IST when hours end at 13:00) |
| `BAD_REQUEST` | 400 | Malformed UUID or malformed JSON body |
| `HOST_NOT_FOUND` | 404 | The host does not exist |
| `BOOKING_NOT_FOUND` | 404 | The booking does not exist |
| `NOT_FOUND` | 404 | Unknown route |
| `SLOT_TAKEN` | 409 | The slot already has a confirmed booking |
| `CONFLICT` | 409 | Any other conflict |
| `CLIENT_ERROR` | 4xx | Any other client error |
| `INTERNAL_ERROR` | 500 | Unexpected error (details are logged on the server, never sent to the client) |
 
## Use Cases (UC1 to UC5)
 
The commands below use bash syntax (macOS, Linux, or Git Bash on Windows). On PowerShell, use `curl.exe` and put the JSON bodies in files or single-quoted strings.
 
Set a **future Monday** first. If the date is in the past, slots are rejected as `PAST_SLOT`.
 
```bash
DATE=2026-12-07   # must be a Monday in the future
BASE=http://localhost:3000
```
 
### UC1: Priya (IST) sets Mon to Fri 10:00 to 13:00 with 30-minute slots, and a guest checks Monday
 
```bash
HOST_ID=$(curl -s -X POST $BASE/hosts \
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
  }' | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).id)")
 
curl -s "$BASE/hosts/$HOST_ID/slots?date=$DATE"
```
 
Expected: `200` with 6 slots, from `04:30Z` to `07:00Z` on that date (04:30, 05:00, 05:30, 06:00, 06:30, 07:00).
 
### UC2: Rahul books Monday 10:00 IST
 
```bash
BOOKING_ID=$(curl -s -X POST $BASE/bookings \
  -H "Content-Type: application/json" \
  -d "{
    \"hostId\": \"$HOST_ID\",
    \"start\": \"${DATE}T04:30:00Z\",
    \"guest\": { \"name\": \"Rahul\", \"email\": \"rahul@example.com\" }
  }" | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).id)")
 
curl -s "$BASE/hosts/$HOST_ID/slots?date=$DATE"
```
 
Expected: the booking returns `201` with `"status": "confirmed"`, and the slot list now has 5 slots without `04:30Z`.
 
### UC3: Two guests book the same slot at the same time
 
```bash
curl -i -X POST $BASE/bookings -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"${DATE}T05:00:00Z\",\"guest\":{\"name\":\"A\",\"email\":\"a@example.com\"}}" &
curl -i -X POST $BASE/bookings -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"${DATE}T05:00:00Z\",\"guest\":{\"name\":\"B\",\"email\":\"b@example.com\"}}" &
wait
```
 
Expected: one response is `201`, the other is `409` with `"code": "SLOT_TAKEN"`. The automated version in `test/bookings.e2e-spec.ts` fires 10 requests in parallel.
 
### UC4: Invalid slot, past slot, and end-of-hours slot
 
```bash
# 10:10 IST (not a slot start) -> 400 INVALID_SLOT
curl -i -X POST $BASE/bookings -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"${DATE}T04:40:00Z\",\"guest\":{\"name\":\"Guest\",\"email\":\"g@example.com\"}}"
 
# A past time -> 400 PAST_SLOT
curl -i -X POST $BASE/bookings -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"2020-01-06T04:30:00Z\",\"guest\":{\"name\":\"Guest\",\"email\":\"g@example.com\"}}"
 
# 13:00 IST (hours have ended) -> 400 INVALID_SLOT
curl -i -X POST $BASE/bookings -H "Content-Type: application/json" \
  -d "{\"hostId\":\"$HOST_ID\",\"start\":\"${DATE}T07:30:00Z\",\"guest\":{\"name\":\"Guest\",\"email\":\"g@example.com\"}}"
```
 
Expected: all three return `400` with `INVALID_SLOT` or `PAST_SLOT`.
 
### UC5: Rahul cancels his booking
 
```bash
curl -i -X POST $BASE/bookings/$BOOKING_ID/cancel
curl -s "$BASE/hosts/$HOST_ID/slots?date=$DATE"
```
 
Expected: the cancel returns `200` with `"status": "cancelled"`, and `04:30Z` is back in the slot list. The slot can then be booked again.
 
To list bookings: `curl -s "$BASE/bookings?hostId=$HOST_ID"`
 
## How Double Booking Is Prevented
 
- **A partial unique index in the database.** `uniq_confirmed_slot` on `bookings (host_id, start_at) WHERE status = 'confirmed'` allows only one confirmed booking per host and start time.
- **Insert first, instead of check then insert.** A "check if free, then insert" approach has a race window where two requests both see the slot as free. `BookingsService.create` skips the check, inserts directly, and catches Sequelize's `UniqueConstraintError`, which it maps to `409 SLOT_TAKEN`. The database decides who wins.
- **Cancelling frees the slot and keeps the history.** Cancel runs one atomic `UPDATE ... WHERE id = :id AND status = 'confirmed'` that sets the status to `cancelled`. The partial index only covers confirmed rows, so the slot is immediately bookable again and no row is deleted.
- **Works with multiple app instances.** The uniqueness rule lives in the database, so it holds even if several copies of the API run at the same time.
- **The slot list is only a convenience.** `GET /hosts/:id/slots` can be out of date by the time a guest books, so `POST /bookings` never trusts it.
## How Timezones Are Handled
 
- A host stores working hours as local wall-clock times (for example `"10:00"` to `"13:00"`) together with an IANA timezone name such as `Asia/Kolkata` or `America/New_York`. Names are validated with Luxon. Fixed offsets such as `+05:30` are never stored, because offsets change with daylight saving time.
- `generateSlots` reads the requested `YYYY-MM-DD` as a calendar day in the **host's** timezone, builds the slots with Luxon, and converts each start time to UTC.
- Booking times (`start_at`, `end_at`) are stored as `timestamptz` and compared as instants in UTC.
- Daylight saving changes are handled by the IANA timezone database. A unit test covers New York in winter (EST) and summer (EDT).
## Assumptions
 
- Slot start times in responses and the `start` value in booking requests are UTC ISO 8601 timestamps ending in `Z`.
- `start` must exactly match a slot start for that host. `endAt` is `start` plus `slotMinutes`.
- Past slots are hidden from the slot list and rejected when booking (`PAST_SLOT`).
- Weekdays use ISO numbering: `1` is Monday and `7` is Sunday.
- Working hours repeat every week. A window that does not divide evenly into slots drops the leftover partial slot at the end.
- The date in the slots query is a calendar day in the host's timezone, not the guest's.
- Cancelling is safe to repeat: cancelling an already cancelled booking returns `200` with the booking unchanged.
- A host has no authentication in this version, so anyone with a booking id can cancel that booking.
## What I'd Improve With More Time
 
- Authentication and authorization for hosts and guests (JWT or API keys), so only the right person can cancel or list bookings
- Idempotency-Key support on `POST /bookings`, so client retries are safe
- A date-range slots endpoint (`from` and `to`)
- Per-date overrides, days off, and holidays
- Pagination on `GET /bookings`
- Rate limiting on the public endpoints
- Email notifications and calendar invites on booking and cancellation
- Showing slots in the guest's timezone
- A CI pipeline that runs the unit and e2e tests against Postgres on every pull request
## Project Structure
 
```text
src/
├── bookings/   # Booking model, create/cancel/list service, DTOs, controller
├── common/     # AppException and the global exception filter
├── config/     # Environment validation and Swagger setup
├── database/   # Sequelize / PostgreSQL connection module
├── hosts/      # Host model, timezone validator, DTOs, service, controller
└── slots/      # Pure slot engine (Luxon), availability service, DTO, controller
db/
├── config.js   # sequelize-cli connection config
└── migrations/ # Schema, including the partial unique index
test/           # End-to-end tests (concurrency, cancel and rebook, invalid slots)
```
 