# Campus release

## Before opening a campus

1. An institution administrator confirms the official campus name, public support address and review target. New listings are blocked while the name is a placeholder. Existing listings remain visible.
2. Enrol an authenticator and establish recovery coverage with another administrator before requiring MFA across staff accounts. Verify the Supabase Auth leaked-password setting separately. Application SQL cannot turn that provider control on.
3. Assign a separate listing to each bookable unit. Add the internal asset tag in equipment controls. Use a separate `Kit: Charging cable` specification for each accessory. Add room capacity as `Capacity: 60`. Capacity describes seating, not simultaneous reservations.
4. For supervised units, publish training and safety directions, verify the student's clearance, and arrange independent inspection coverage. At collection the student opens Check out. The assigned manager or shift delegate checks the student ID and physical label, then enters the five-minute reference under Supervised collections. The student checks release and completes checkout before the item leaves. Expired references require a fresh check.
5. Damage, missing equipment and supervised returns pause reservations pending inspection. For supervised repairs, the manager sends a Testing update. Another campus administrator verifies safety in Incidents. The manager records the repair summary and final safety check. Never include private staff details in a student update.
6. Verify notification provider credentials and the reminder schedule. Confirm the private calendar endpoint can access the existing server-only service key before distributing subscriptions. Treat calendar URLs as secrets and revoke or rotate them after exposure.

## Release and recovery

Run the application, database and student-and-manager workflows on disposable fixtures. Inspect the privileged-function and RLS tests alongside the workflow results. Compare the migration content on the tested branch with the SQL to be applied. Check for duplicate open loans and review all pending inspections before applying. The custody index intentionally fails on conflicting loans. Reconcile the real handovers first.

Apply the campus migration once, verify the hosted ledger and use its version in the filename. Confirm that no anonymous actor can invoke the custody, review or staff APIs. Compare booking totals, open repairs, calendar access and catalogue availability. Do not run synthetic fixtures against the hosted project.

If the UI fails, redeploy the previous known-good frontend and retain the custody controls. Older clients cannot authorise supervised release or complete a supervised repair. Pause those operations until the compatible client is restored. For database failures, stop writes, inspect the ledger, test a corrective migration against a restored copy and reconcile changes before any cutover. Confirm the available backup and point-in-time recovery options with the project owner before relying on them.

## Coverage of the audit

The following groups track delivered behavior and remaining acceptance work. A working control does not certify a campus policy, device or external service.

| Audit | Delivered | Remaining verification or scope |
| --- | --- | --- |
| 01–03 | One open loan per unit, return inspection states, immediate safety holds, stale quota release | Monitor existing uncollected bookings without deleting history |
| 04–07 | Campus setup, live inventory ordering, accurate booking labels, staff MFA controls | Official name, recovery staffing, leaked-password setting |
| 08–11 | Public three-role sample, date and duration search, room information, price and time comparison | Account sync for project shortlists, specialist templates and verified campus content |
| 12–15 | Validated sign-in intent, onboarding and support settings, clearance information, prioritised queues | Test institutional OAuth and email across devices |
| 16–18 | Conflict context, reasons, appeals, protected approved changes and durable retry receipts | Campus appeal deadline and independent allocation review policy |
| 19–22 | Ranked previews, cancellation watches, weekly receipts and cancellation, calendar updates and revocable feed | Real calendar-provider refresh intervals |
| 23–26 | Supervised release, kit checks, paired evidence, incident creation, private service history, independent safety review | Audited offline fallback, formal corrections and dispute deadlines |
| 27–30 | Manager work queue, publication checks, limited release shifts, custody transfer guard and timed offers | Wider delegated roles, pooled stock and provider delivery confirmation |
| 31–35 | Status cues, responsive spacing, shorter transitions, overlay and focus improvements | Additional complex-form unsaved-change warnings and visual regression review |
| 36–38 | Duration-aware schedule, keyboard and accessibility tests, compact Hindi and low-data details | Screen readers on physical devices and native review of translated safety and transaction flows |
| 39–42 | Paged booking queries, server-rendered first page, cancellable refreshes, optional local p75 export, lighter assets | India field samples and equivalent regional comparison. No infrastructure relocation |
| 43–46 | Grant inventory, server upload checks, authenticated downloads, orphan report, privacy requests and targeted indexes | External malware scanning, quarantine and retention policy. No automatic file purge |
| 47–49 | Reservation and usage separation, downtime, delivery queue metrics and launch checklist | External bounces and synthetic delivery monitoring |
| 50–52 | Individual asset tags, kit requirements, small-cohort suppression, custody events linked to handover IDs | Pooled inventory, configurable turnaround, complete override reporting and common event metadata across older workflows |
| 53–55 | Shared booking types and pagination, database release checks, cross-role and retry regression tests | Full regenerated type baseline, more visual baselines and physical-device tests |
