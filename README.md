# Inlife Booking System

Consultation booking and policy application tracking for Inlife insurance agents,
their clients, and the administrators who run the agency.

Clients book a consultation with a licensed agent about a specific product; the
agent confirms it, meets them, and files a policy application that moves through
underwriting to a decision. Administrators manage products, people, and see the
whole book of business.

## Quick start

```bash
cp .env.example .env          # then set SESSION_SECRET (see below)
npm run setup                 # install, generate client, create DB, seed demo data
npm run dev                   # http://localhost:3000
```

Generate a session secret with:

```bash
openssl rand -base64 32
```

### Demo accounts

The seed creates a working agency. Password for all of them is `Password123`.

| Role | Email |
| --- | --- |
| Administrator | `admin@inlife.example` |
| Agent | `marco.reyes@inlife.example` |
| Agent | `aileen.santos@inlife.example` |
| Agent | `dennis.cruz@inlife.example` |
| Client | `jenny.lim@example.com` |

## What each role can do

**Clients** browse products, pick an agent, and take a slot from that agent's
real availability. They can reschedule or cancel their own bookings, follow their
applications, and withdraw one before a decision is made.

**Agents** get a seven-day schedule board, a queue of bookings waiting to be
confirmed, and full control of their own availability — weekly working hours,
time off, consultation length, buffers, notice period, booking horizon and daily
cap. They confirm, complete or mark no-shows, keep private consultation notes,
book on a client's behalf, and file and drive applications.

**Administrators** see agency-wide figures and the application pipeline, manage
the product catalogue and its coverage limits, create and deactivate accounts,
and assign which agents may sell which products.

## The scheduling engine

The part most likely to be wrong in a booking system is the availability maths,
so it is isolated in [`src/lib/scheduling.ts`](src/lib/scheduling.ts) as pure
functions with no database or framework imports, and covered by unit tests.

Availability is authored in each agent's own timezone ("Tuesdays, 09:00–17:00")
but every instant is stored in UTC. A slot is offered only if it survives, in
order: the minimum-notice window, the booking horizon, the agent's weekly rules,
any time off, existing appointments padded by the agent's buffer, and the daily
cap.

Two properties are worth calling out:

- **Daylight saving is handled at the boundary, not ignored.** Converting a
  wall-clock time to UTC verifies its result — a candidate is only correct when
  the offset in force *at that candidate* is the one used to build it. A single
  uncorrected pass is wrong for times just after a transition. Wall-clock times
  that do not exist (the hour skipped by spring forward) resolve forward past the
  gap; ambiguous times in autumn resolve to the first occurrence.

- **The slot list is a convenience, never the authority.** `checkBookable` runs
  again inside the same database transaction as the write, using the transaction
  client, so a stale browser or a hand-crafted request cannot double-book an
  agent. Staff booking on a client's behalf may work around published hours, but
  no one may create an overlap.

## Testing

```bash
npm test          # unit tests: scheduling engine and timezone maths
npm run test:e2e  # end-to-end: booking, cancelling, confirming, applications, admin
npm run test:all  # both
```

The end-to-end suite resets and reseeds the database, builds, and starts its own
server on port 3210. If the environment ships a Chromium that does not match the
installed Playwright version, point it at that binary:

```bash
CHROMIUM_PATH=/path/to/chrome npm run test:e2e
```

## Architecture

| Path | What lives there |
| --- | --- |
| `src/lib/scheduling.ts` | Availability engine — pure, tested, no I/O |
| `src/lib/timezone.ts` | Timezone conversion built on `Intl`, no date library |
| `src/lib/enums.ts` | Domain enums, labels, and the status-transition rules |
| `src/lib/auth.ts` | Password hashing, signed session cookies, role guards |
| `src/lib/validation.ts` | Zod schemas for every form boundary |
| `src/server/scheduling-service.ts` | Binds the engine to the database |
| `src/server/queries.ts` | Read queries, each scoped by role in one place |
| `src/server/actions/` | Server actions — every mutation, with authorisation |
| `src/app/` | Routes (App Router, server components by default) |
| `src/components/` | Shared UI and the client-side interactive pieces |
| `prisma/` | Schema and seed data |

Built with Next.js 15 (App Router), React 19, TypeScript, Prisma, Tailwind CSS 4,
Zod, and Vitest + Playwright.

### Notable decisions

- **Server Actions rather than a REST layer.** Mutations are type-checked
  end-to-end and authorisation sits next to the write it protects. Every action
  re-derives the caller's identity from the session cookie; nothing trusts a form
  field for who you are.

- **SQLite by default.** The project runs with no external services. Prisma
  cannot express native enums or JSON columns on SQLite, so those are `String`
  columns constrained in the application layer and documented in the schema.
  Moving to Postgres is a one-line `provider` change.

- **Money in minor units.** Coverage and premiums are whole centavos, so no
  arithmetic touches a float. Formatting is the only place it becomes a decimal.

- **Roles are checked on the server, on every request.** The session cookie
  carries only a user id; role and active status are read from the database each
  time, so deactivating someone or changing their role takes effect immediately
  rather than whenever their token happens to expire.

- **Status changes go through explicit transition tables.** An application cannot
  jump from draft to approved, and a client can withdraw their own application but
  never approve or decline it.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Prisma connection string. Defaults to a local SQLite file. |
| `SESSION_SECRET` | Signs session cookies. Must be at least 32 characters. |
| `NEXT_PUBLIC_DEFAULT_TIMEZONE` | Default IANA timezone for new agents. |

The app refuses to start a session rather than sign cookies with a weak or
missing secret.

## Useful commands

```bash
npm run dev          # development server
npm run build        # production build
npm run typecheck    # tsc --noEmit
npm run db:reset     # drop, recreate and reseed the database
npm run db:studio    # browse the data in Prisma Studio
```
