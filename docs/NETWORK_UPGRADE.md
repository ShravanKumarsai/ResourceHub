# University network upgrade

> Recovery copy. This describes the intended release. The recovery branch contains only a subset of its files. Do not deploy this branch.

## Release order

Six migrations follow the campus pilot schema. Run them in timestamp order on a disposable copy with Supabase Auth and Storage. Compare the target migration history before applying. Keep the previous application version available during database verification. All new tables have RLS and no direct application grants. Public SQL entry points invoke explicitly scoped operations with the caller’s identity.

| Migration | Where to verify | Important checks |
| --- | --- | --- |
| campus_discovery | University setup, Universities, Discover | Invite expiry, verified email, enrollment validation, public vs private data |
| planner | Student → Session planner | Conflicts, limits, idempotent group requests, alert scheduling |
| equipment_safety | Equipment service and Training passport | Local and partner training, service threshold, handover, independent clearance |
| research_finance | Projects, Faculty supervision, Finance review | Grant balance, campus isolation, MFA and receipt uniqueness |
| safety_center | Security & privacy and Network administration | Session ownership, consent, dispute hold, scanner checks |
| campus_impact | Institution → Reports | Campus isolation, actual hours, small-screen tables and empty periods |

Run the full database suite including the reviewed function allowlist and parallel reservation tests. Run the Next production build and the browser workflows with synthetic accounts. The handover tests modify their fixture, so use a new fixture for every run. Check that all six migrations are in place before enabling the upgraded app. If application rollback is required, preserve financial, safety and consent records. Coordinate a forward fix for the database.

## Feature coverage

- **1–6**. A verified campus can publish a branded profile, organize laboratories by department, import rosters with validation reports, review academic years and end dates, and issue short-lived invitations. A link cannot grant an approved role.
- **7–12**. Students can search a flexible window, compare openings in a calendar, select common slots, save bundles, watch an unavailable plan, and allow travel time. Campus reservation limits apply across the entire selection.
- **13–18**. Research discovery uses words and related methods, lab capability and sample filters, an opt-in map and distance, pricing, access and availability comparisons. See [campus workflows](CAMPUS_WORKFLOWS.md).
- **19–24**. Shared colors, spacing, icon labels, empty states, a dashboard customization sheet, and Ctrl or Command + K support navigation and record search. Metric visibility and order stay in this browser for each overview. Reordering updates keyboard order. Each dashboard retains its original operational alerts.
- **25–30**. Installation, launcher shortcuts, the three-step planner, swipe and button alternatives, encrypted booking references, data saving, larger type and Hindi guidance are covered in [mobile access](MOBILE_ACCESS.md).
- **31–42**. Equipment passports include service intervals, condition, stock, technician work and retirement. Training records include versioned rules, an assessment, practical verification and recognition by a partner campus. Urgent reports notify campus staff in the app. See [campus workflows](CAMPUS_WORKFLOWS.md).
- **43–48**. Research teams can associate experiment plans, publications, outcomes, sessions, grant allocations and campus settlement records. See finance controls below.
- **49–54**. Security and privacy cover session revocation, optional passkeys, authentication history, privileged activity, scan delays, [isolated recovery](RECOVERY_DRILL.md), consent, disputes and evidence holds.
- **55–60**. Campus reports include hourly utilization, unmet demand, project impact, allocation concentration, missed collections, accepted service costs and repair downtime. The operator console covers university verification, health, disputed records and aggregate network counts.

## Research and finance controls

Open a project to share an experiment plan. Linking a publication or outcome requires a booking already shared with that team. Only accepted team members and the lead can read the timeline. An active campus staff member who accepted a supervisor invitation can open the supervisor view after MFA. Scheduling and laboratory access still require campus approval.

A grant is a project-level allocation tracked against one cost centre. The planning budget and manual adjustment entries remain separate estimates. The project lead submits a completed session with a confirmed return. The server derives the charge from the booked hourly rate and custody duration. Project locking serializes commitments. An invoice cannot exceed the available allocation or be duplicated for the same session. Submitting reserves the funds. Declining releases them. Settlement moves the amount from committed to spent. A decline is final for that session in this release.

A campus administrator with MFA reviews invoices for the campus that hosted the session. An administrator cannot approve their own request. Confirm the university and invoice reference against the actual accounting record before entering a receipt. A receipt reference must be unique within the campus.

UPI is off by default. After campus finance independently verifies the receiving account, configure the server with the institution UUID in `RESOURCEHUB_UPI_CAMPUS` and its verified payment address in `RESOURCEHUB_UPI_VPA`. One configured beneficiary is supported per deployment. Only the project lead sees the UPI link and QR on approved invoices for that campus. Verify a test payment with campus finance before enabling live use. A transfer attempt never marks an invoice paid. Bank reconciliation remains manual.

## Security and operator controls

- Configure the Supabase Auth passkey relying party and exact deployment origins before setting `NEXT_PUBLIC_RESOURCEHUB_PASSKEYS=true` at build time. Test registration, sign-in, removal and an alternate sign-in method with a dedicated account on a supported device. Keep the flag off if the provider does not support passkeys. Staff MFA requirements still apply.
- The device page lists up to 100 sessions. Revocation removes another session owned by the current user. Previously issued access tokens can remain valid until expiry. Confirm the hosted database owner can revoke Auth sessions on a test project first.
- Authentication history and failure counts depend on Supabase audit events. A zero count cannot establish that no attempts failed. Use the provider’s Auth logs to investigate. No credentials, raw authentication payloads or evidence links enter the operator dashboard.
- Operators require a current pilot grant and MFA. The scanner screen reports pending, blocked, clean and overdue objects by current generation. The poll timestamp records queue access by the service. Check the scanner job logs for engine or signature failures, particularly when polling stops. A blocked verdict can include a file that could not be cleared.
- Optional research consent is recorded as a versioned decision and defaults to off. This upgrade sends no research invitations automatically. Campus correction and removal reviews stay in Account. A dispute prevents the applicant’s evidence from entering the retention review queue until independently resolved. Separate campus/legal holds continue to apply. No automatic purge runs.

## Interpreting reports

Heatmap cells count hours in custody across instruments in IST. Savings sum positive differences between current listed and recorded session rates for priced usage. These estimates are sensitive to price changes. Fairness indicators count awarded bookings and missed collections without naming individuals. Verify exceptional cases before changing booking policy. Demand extrapolates waiting and expired requests from the selected period to 30 days. At least three distinct people and ten projected requests trigger a suggestion to compare extended hours with additional capacity. No purchase or allocation decision is automated.
