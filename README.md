# ResourceHub

ResourceHub is a Next.js 16 App Router application for discovering and managing
shared institutional equipment and spaces. It uses React, TypeScript, Supabase
Auth, and PostgreSQL with row-level security.

## Run locally

Requirements: Node.js 24+ and Corepack (included with Node.js).

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

Useful checks and production commands:

```powershell
corepack pnpm exec tsc --noEmit
corepack pnpm build
corepack pnpm start
```

The project is pinned to pnpm 12.3.4 in `package.json`; use the checked-in
`pnpm-lock.yaml`.

## Supabase setup

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in
`.env.local` for local development and in the hosting provider for deployment.
The browser client uses only the publishable key. Never expose a service-role
key in browser code.

Auth callbacks exchange the verification code, and new applicants create
pending institution memberships. A requested role is not an authorization
grant. Server-side route and action checks use the authenticated session,
active membership and approved institution role; database RLS remains
enabled. Memberships use `public.institution_memberships`.

The development-only `GET /api/dev/supabase-connection` endpoint performs a
read-only, zero-row query using the server client. It is not available outside
development and does not create or change data.

## Persisted workflows

Resource discovery and listings, resource management, bookings and booking
decisions, handover condition reports, incident records and events, activity
history, institution membership operations, in-app notifications, saved
resources, and favourites use Supabase-backed reads or mutations with their
existing server authorization and database policies.

The former shared browser demo store and seeded business records have been
removed. This browser stores theme preferences, recent history and named
shortlists. Database errors are shown explicitly.

Availability conflict checks and waiting-list workflows require
`20261101030000_availability_waiting_list.sql`. Until that migration is
applied and verified, those controls report that they are unavailable; they
do not fabricate queue positions or treat a failed query as an open slot.
Single bookings use the five-argument RPC with an idempotency key.
Weekly requests and rescheduling use separate transactional functions.
The database enforces limits and training checks. See the [operations guide](docs/OPERATIONS_RELEASE.md).

Email and browser push delivery require the notification-delivery migration,
provider configuration, and the protected scheduled endpoint. They are
optional and are not considered operational until configured and tested.
In-app notifications remain separate from outbound delivery.

## Equipment directory

Read the [design review and screenshots](docs/DESIGN.md). Campus schedules and reports
use IST (Asia/Kolkata) and hourly rates are in INR. The migration preserves
booking instants and does not convert monetary amounts. Check for nonzero
legacy rates before rolling it out to another installation.

In **Equipment**, the listing owner can permanently delete unused equipment.
Use **Archive** for resources with protected history.

## Database migrations

The ResourceHUB deployment includes the 23 migrations through
`20261223160842_india_and_manager_deletion.sql`. See the [rollout verification](docs/SECURITY_REVIEW.md).
For other environments, compare migration history and schema before applying
pending migrations in timestamp order.

Do not replay already-applied migrations or apply these blindly to production.
The reservation-control migration keeps the confirmed-booking exclusion
constraint and existing public discovery grants and policies. Its independent
institution settings default to 3 active reservations and 2 distinct
overlapping resources per user. Time intervals are half-open `[start, end)`;
adjacent bookings do not overlap. It adds atomic idempotency, persistent rate
limiting, and administrator-managed limits. The availability migration adds
privacy-scoped conflict checks and persistent waiting-list operations.

The archive/favourites migration preserves resources and booking history,
prevents physical resource deletion, records archive/restore activity, and
adds user-owned saved-resource rows with RLS. The notification migration adds
opt-in channel preferences, push subscriptions, a bounded/retryable delivery
queue, deduplicated booking reminders, and waiting-list offer notifications.
Email uses Resend; web push uses VAPID. The scheduled endpoint is configured
for Vercel daily as a fallback and rejects requests without a sufficiently long
`CRON_SECRET`.

Run SQL migration tests only against a disposable local or staging database:

```powershell
supabase start
supabase db reset
supabase test db
```

These commands require the Supabase CLI and Docker and must be run only after
checking the CLI is targeting the local stack. The pgTAP tests are under
`supabase/tests/`. Do not use `supabase db push` as a substitute for review.

## Notification delivery configuration

The optional server-side configuration is listed, without values, in
`.env.example`:

- `CRON_SECRET` (at least 32 characters)
- `SUPABASE_SERVICE_ROLE_KEY` (server-only)
- `RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` for email
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`
  for browser push

Keep all secret values in the hosting provider's secret manager or an
untracked `.env.local`; never commit them. Configure browser push only over
HTTPS and verify delivery in a non-production environment first.

See the [security and rollout notes](docs/SECURITY_REVIEW.md) and [product review](docs/PRODUCT_REVIEW.md). Run `pnpm test` with Node 24.

## University network

See [institutional access operations](supabase/operations/institutional-access.md) for first-administrator verification, enrollment, visiting student endorsements, research applications, equipment permissions and pricing.

## University network upgrade

See the [upgrade and configuration guide](docs/NETWORK_UPGRADE.md), [campus workflows](docs/CAMPUS_WORKFLOWS.md), [mobile access](docs/MOBILE_ACCESS.md) and [recovery drill](docs/RECOVERY_DRILL.md) for the six migrations after the campus pilot, dashboard controls, equipment safety, project finance and staged verification.
