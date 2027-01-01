# ResourceHub operations release

## Using the new features

| Area | Where to start | How it works |
|---|---|---|
| Discovery | [Explore](https://resourcehub-delta.vercel.app/explore) | Inventory drives categories and suggestions. Search understands phrases such as “find free equipment for microscopy” and quoted names. It uses PostgreSQL text search and bounded result pages. |
| Sign-in | [Log in](https://resourcehub-delta.vercel.app/login) | Single-role members enter their authorized workspace. Multi-role members can switch from the account menu. Provider sign-in still requires an approved membership. |
| Scheduling | Book from a listing | Choose a time in the laboratory’s zone. Book once or weekly for two or three sessions. If one week cannot be booked, the entire series is rolled back. An owner-reviewed group request records party size. It confers no additional training clearance. |
| Safety | My resources → Edit → Equipment label, training & maintenance | Fill in training and safety instructions. Verify each student’s training record independently and set an expiry. The asset tag and maintenance notes stay private. A printed QR code opens the public listing. Only an authorized student can collect or return a booking. |
| Administration | [Reports](https://resourcehub-delta.vercel.app/institution/reports) | Download totals for the last 7, 30 or 90 calendar days. Reports count scheduled hours and activity visible to the institution. Dashboard filters apply within the current page. |
| Access and privacy | Account | Download your own records, sign out other sessions, or clear recent history. A workspace preference never grants a role. |
| Mobile | [Low-data catalogue](https://resourcehub-delta.vercel.app/lite) or [हिन्दी](https://resourcehub-delta.vercel.app/hi) | Install from a supported browser. An offline screen explains how to reconnect. Booking, account actions and live availability require a connection. Listing content and account flows remain in their original language. |
| Projects | [Research shortlists](https://resourcehub-delta.vercel.app/explore/compare) | Compare up to four public listings across campuses. Named lists live in this browser. A shared URL contains listing IDs, excludes the project name, and rechecks publication. Each institution decides access. |

## Collecting and returning equipment

Open **Collect & return** or follow the link from **My bookings**. Students can check out their own approved bookings from the exact start until just before the end. A missed session stays in booking history. An outstanding loan stays returnable even when overdue.

Select the checks you completed, choose a condition and add any notes or private evidence. Damage requires a description of at least ten characters. After checkout, use **Return by** to plan your return. An institution may set a shorter usage limit than the booking duration. Bring the resource back and choose **Return resource** to file the final report. Recent returns show the saved time in IST and whether the deadline was met.

### Manager inspections

1. Follow **Review handovers** on the manager dashboard or open **Handover → Needs review**. Each card shows the student's report, scheduled times and any attached evidence.
2. At collection, check the equipment with the student. Choose **Verify checkout** and select the condition you observed. Your assessment is shared with the student and cannot be edited after saving.
3. Once the student reports a return, receive the equipment and inspect it again. Choose **Confirm return**. If the checkout was never verified, the record shows that gap. You can still confirm receipt. A missed deadline appears as overdue even before the scheduled job records a late flag.
4. Describe any damage or different assessment in at least ten characters. Both assessments remain visible. Follow the incident process separately for damage or safety concerns. **Returns confirmed** lists signed returns. Refresh the list if a student has just submitted a report.

Only the assigned manager with an active role can sign, and nobody can sign their own booking. The student's return report ends the booking and sets the return time. Manager confirmation is an independent inspection, so review delays never change a student's late status. Earlier reports have no manager signature until explicitly reviewed.

## Planning a booking

With an active student membership, open a resource at your institution and choose **View weekly schedule**. The schedule shows seven dates starting today in the lab’s time zone. Move by week, choose a starting date or use **Today** to return. **Refresh schedule** checks for recent changes.

Each confirmed or in-use session appears separately. Sessions crossing midnight appear on both dates. Green **Open** windows combine consecutive free slots. Select a window to start at its first available time, then adjust the start and end in the day picker. This selection reserves nothing. The app rechecks availability before booking. Pending requests can still be requested, while temporary holds and maintenance restrict access.

The schedule excludes borrower names, booking IDs, purposes and maintenance notes. The example below uses a test lab and synthetic bookings.

![A confirmed session from 10:00 to 12:00 on Thursday leaves two open windows. Friday has a maintenance break at noon.](weekly-schedule.png)

## Operational rules

1. An administrator should replace placeholder institution names in the dashboard. Managers should distinguish similar machines by lab and asset tag. Catalogue cards identify location. No listing is merged or deleted automatically.
2. Listings matching “hydraulic machine” or “hydraulic press” in the name or description have a persistent mandatory review flag. Managers must classify other high-risk equipment manually. Renaming equipment does not remove mandatory review. Only change a mandatory classification after a documented institutional review.
3. Pending requests may be submitted while training is arranged. Approval and collection require current clearance covering the full session where review is required. A verified account alone cannot satisfy this requirement. Returns remain possible. An investigating critical incident also blocks new bookings and collection until resolved.
4. Set the lab time zone and booking rules together. The picker defaults to 08:00–20:00 with 30-minute intervals. Saving opening hours enforces them in PostgreSQL. A hold lasts 30 minutes by default and never extends past the session start. Expired offers advance through the existing minute scheduler.
5. Rescheduling cancels and replaces a reservation within one transaction. A replacement may require fresh approval. Re-export changed calendar events. Calendar files and links do not sync changes automatically.
6. Import up to ten inventory drafts per CSV. Review each draft before publication. Concurrent imports can still duplicate entries. Upload checks in the browser complement storage quotas and private RLS, and do not provide a malware scanning service.

## Provider setup and limits

- Configure Google or Microsoft in Supabase Auth, register the callback URLs and validate provider tenant and email policies before enabling the matching environment variable in `.env.example`. Test with a disposable identity on a non-production deployment.
- TOTP challenges protect workspace pages and server actions for enrolled users. Enrollment defaults off. Administrator-wide MFA enforcement requires a recovery procedure and consistent assurance checks on direct data access. The Free plan cannot enable hosted leaked-password protection.
- Email notifications require a Resend key and verified sender. Browser push requires VAPID credentials. The [scheduler runbook](../supabase/operations/accountability-scheduler.md) describes the worker. Monitor the HTTP result, delivery readiness and queue outcomes separately.
- A permanent hosted test environment, live institutional provider credentials, authoritative lab policies, identity recovery and verified institutional branding require operator setup. No production user accounts are created during release validation.

## Release checks and remaining work

The isolated local staging stack used synthetic student, manager and administrator accounts. Checks covered sign-up, recovery, role boundaries, TOTP, account export, remote sign-out, booking and rescheduling, waiting-list redemption, equipment review, handover and incident evidence, draft import and reports. CI runs the application tests, public Chromium tests and database assertions plus a separate concurrent administrator test.

To repeat the two-tab handover test, point RESOURCEHUB_TEST_URL at a 127.0.0.1 production build backed by disposable local Supabase. Use a synthetic student with an approved session already in progress and at least five minutes remaining. Supply RH_TEST_STUDENT_EMAIL, RH_TEST_STUDENT_PASSWORD and RH_TEST_HANDOVER_BOOKING in the environment and run `pnpm exec playwright test e2e/handover.spec.ts`. To exercise both inspections, also set RH_TEST_OWNER_EMAIL and RH_TEST_OWNER_PASSWORD for the assigned manager. This test completes the booking and records a simulated damage report. Use a new fixture on each run.

At rollout, seven of nine resources required mandatory training review, including both publicly listed machines. No upcoming approved bookings or open offers were found during the preflight check. Confirm instructions and training with the lab before processing requests.

Full account translations, shared team permissions, department-specific quotas, indoor maps and predictive maintenance remain future work. The institution still needs to validate screen-reader use on devices, outbound notification delivery, backup restoration, monitoring and a malware scanning service.

## Validation

Run `pnpm test`, `pnpm typecheck`, `pnpm build` and `pnpm exec playwright test`. Playwright starts a local production server by default. Set `RESOURCEHUB_TEST_URL` to reuse a running staging server. Run database tests only on a disposable local instance. The GitHub workflow provisions a separate Supabase stack and uses its local TCP credentials for the concurrency suite.

For deployment, apply the three operations migrations in order and check the migration ledger, role grants, catalogue totals, queue worker and scheduler response. A previous application build can read the expanded waiting list response. Keep database safety checks in place when rolling the application back. Never delete operational data to roll back the UI.

## Damage and repairs

- At return, selecting Damaged preselects Place under maintenance. Confirming with this selected saves the inspection and blocks bookings in one transaction. If damage was reported by either party, the manager can also start maintenance later under Returns confirmed.
- The dashboard and Handover → Under maintenance show outstanding work. Only the assigned active manager can record a repair. Complete repair requires a summary and a safety check. The student can read the summary, so omit private service and staff details.
- Holds have no expiry. Existing reservations stay on file, cancellation and returns remain possible, and unusable live offers go back into the queue. Affected borrowers receive in-app updates. Missed sessions are never extended. Only students who request an automatic move can be rebooked automatically.
- Each return has one repair cycle. Clearing one hold preserves other open repairs, listing settings, scheduled servicing and incident restrictions. Use the incident workflow separately for investigations.

## Moving a booking affected by repair

In My bookings → Reschedule, rank up to three different times in IST. Use Add another time and the arrows to change their order. At least one time must be open when saving. The other times can become available during the repair. For a confirmed booking, select Request automatic move to authorize one pass through the list when the last repair closes. This replaces the original time even if the repair finishes early. Students can edit or clear the request during repair. Turning off automatic moves saves a manual preference. Older preferences and pending requests stay manual.

Before waiting-list offers resume, the system tries exact times in order of original confirmation, breaking ties by creation time and booking ID. For each student the first eligible choice wins, even when a later choice is earlier in the day. Processing stops on success. A move keeps the approval and reference, releases the old slot and resets the start reminder. The new session must be no longer than the approved one. The system rechecks the displayed hourly rate, membership, training, operating hours, other sessions, holds and service windows. A pending replacement takes precedence.

Students see the confirmed choice number or reasons for skipped times in My bookings and should update any exported calendar entry. Managers receive a summary. If a move fails, the original stays on file. Use Review preferred time, Review choice or Reschedule to submit a change manually. A session missed during repair can still be moved or cancelled.

Find alternatives compares up to 50 listed resources at the same institution, prioritizing the same category and time. Students should check that the equipment is suitable, review costs and confirm eligibility again. Previously approved sessions remain approved until the replacement is confirmed. Declining or withdrawing a change preserves the original. Checking out or cancelling the original withdraws the outstanding replacement. Pending requests have no guaranteed slot and follow the normal replacement rules.

## Worker and server monitoring

Apply `20270101024847_ops.sql` before deploying the web code. After deployment run the Private evidence scanner workflow on main. Sign in to `/operator` with a verified, unexpired operator account and a second factor. Check that a completed scan appears and review the next daily notification run.

- The scanner polls every 15 minutes. A poll confirms connectivity only. The scanner also runs both controls daily at 05:37 IST, even with an empty queue. Missing polls for 30 minutes, over-age evidence or no completed scan for 26 hours warrant checking GitHub Actions, ClamAV signature updates and the application deployment. Keep unverified files quarantined. A detected file counts as a completed check.
- Notifications run daily at 05:30 IST. Review failed or partial runs, expired locks and jobs delayed over 26 hours. Check Vercel cron authorization, service credentials and provider settings before retrying. The worker can finish scheduled tasks while delivery channels are off. Provider acceptance does not guarantee arrival.
- Server errors cover reported Node.js exceptions since the displayed start time, rounded to an hourly boundary. The database stores categories and counts only. When Supabase is unavailable, use deployment logs to check for gaps. Each accepted signal prunes buckets older than 30 days.
- Run `python3 -IB scripts/test-evidence-worker.py` to exercise scanner reporting offline. The local handover workflow runs `node scripts/booking-contention.mjs` after seeding its disposable Supabase fixture. Ten students compete for the same instrument and time, verify hold consumption and roll back. A separate database concurrency suite verifies that only one competing transaction can commit.
