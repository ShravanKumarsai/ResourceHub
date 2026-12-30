# Checking navigation performance

Use a production build and a disposable Supabase project. Seed an approved student, one listed resource, a confirmed booking and a maintenance period. Never reuse a live account or export session cookies for a performance recording.

## What to measure

1. Start Chromium in a new context at 1380 × 870. Record requests with the Next-Router-Prefetch header and count calls to Auth and PostgREST at the staging gateway. Record paths and timings only.
2. Open the landing page, search for the resource, then open its details. Repeat from a fresh session with keyboard focus and a sustained mouse hover. Only the intended card should start preloading. Scrolling past cards on a touch screen should leave the network idle.
3. Sign in, reload the student dashboard and wait 1.8 seconds after its heading appears. Include server calls in the totals. Browser developer tools alone miss server-side session validation.
4. Open Explore, select the listing and time how long it takes for the schedule rows to appear. Verify seven dates, advance and return, then refresh. Confirm the day picker rechecks a selected time even if it previously looked open.
5. Repeat at 390 × 870 with 3× CPU throttling. Check for overflow, hydration errors, keyboard focus and stale results on rapid changes. Separate cold starts from warm runs.

## Reference run

With a 120 ms delay per Supabase call, the earlier build at e84be28 issued 20 background route prefetches on a warm desktop dashboard load and 10 on mobile. The desktop run made 31 backend calls, including 23 user lookups. The revised dashboard made no automatic route requests at either width and the desktop run made nine backend calls, including two user lookups. Exact counts depend on the visible links, authentication configuration and polling interval. These are synthetic observations, not production latency targets.

## Guardrails

- RouteLink disables viewport prefetch. ResourceLink waits for pointer dwell or keyboard focus. The desktop landing test in e2e/public.spec.ts guards against bringing back automatic requests.
- React cache shares verified identity only inside one server render. Leave membership, MFA, row-level security and booking conflict checks in place. Keep private schedules out of shared caches.
- Vercel functions run in arn1 alongside the current Supabase region in Stockholm. If the database moves, review vercel.json and verify the compute region in x-vercel-id on a dynamic response.

## Opt-in campus measurements

Open **Campus speed test** in the public footer. Choose India, Outside India or Unspecified, then start the local test. In the same tab, load each target URL directly, interact with a control and background the tab before returning. Reload for each trial. The test groups document-level readings by the initial route family, viewport width category and chosen region. Client-side transitions stay in the original document’s reading. Capture at least 20 trials per group and compare similar network conditions. Tiny groups are diagnostic only.

Use the footer to download rounded timings or stop and clear. No analytics endpoint receives readings. The last 100 documents remain in this tab’s session storage. The summary uses nearest-rank p75, excludes missing readings and targets LCP ≤ 2,500 ms, INP ≤ 200 ms and CLS ≤ 0.1.

## Email delivery and unread offers

Apply the delivery receipts migration first. Configure the server-only environment variable `RESEND_WEBHOOK_SECRET` using the signing secret for a Resend endpoint at `/api/notifications/receipt`. Subscribe to `email.delivered`, `email.bounced` and `email.complained`. The endpoint needs the existing service-role configuration. Leave the secret unset to disable receipts. Use a different signing secret and test inbox in staging. Only the latest event type and timestamp are stored alongside the existing provider message ID. A delivered status indicates receiving mail-server acceptance. Confirm arrival on a consenting participant’s phone separately.

Run the existing notification scheduler every minute. An unread offer within three minutes of expiry creates a deduplicated alert for the current active resource manager. Institution reports display queue age, failed or delayed jobs, delivered emails, bounces and complaints. An in-app read, an email receipt and a claimed booking are separate signals.
