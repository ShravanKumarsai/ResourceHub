# Campus pilot release checklist

## Release order

Apply the six migrations after institutional access in filename order on a disposable environment. Check that the SQL suites and concurrent administrator test pass. Use the Playwright handover fixture only on loopback. Back up PostgreSQL and Storage separately before production, then restore and verify the backup in isolation. Deploy the application after the migrations. Do not drop the new tables to roll back a client change.

**Prepare the evidence scanner before rollout.** The migration quarantines previously submitted PDFs too. Until the scanner records a verdict, staff cannot issue a new review link. An authorized reviewer needs an active campus role and MFA. Opening the document records a permission event before the app requests a 60-second signed download. A signed URL already issued stays valid until it expires.

The scheduled worker in `.github/workflows/evidence-scan.yml` runs every 15 minutes, on scanner changes to main and on manual dispatch. GitHub scheduling can be delayed. Production OIDC checks bind the repository ID, main, workflow, runner, event and audience. The Supabase service key stays on Vercel. Pending PDFs are processed on temporary GitHub-hosted Ubuntu runners. Files and identifiers are excluded from workflow logs and artifacts. Include this processing in institutional privacy disclosures. Keep workflow changes restricted to trusted maintainers.

The branch preflight uses clean and harmless detection controls without an identity token. The production queue job runs the same checks before scanning. Stale definitions, scanner errors and failed transfers keep files quarantined. Inspect failed runs, monitor the backlog and dispatch the workflow again after correcting the cause. The scanner records the first verdict for the exact object generation. A reviewer must use the audited server route to obtain a signed link. Do not override a blocked verdict to clear a backlog.

Use `node scripts/scan-evidence.mjs --retention` to produce a private review inventory. It includes unattached uploads after seven days and eligible closed cases more than a year past their last decision and validity period. Administrators can place or release holds from **Campus readiness**. This report does not authorize deletion. Obtain policy approval, recheck links and holds, and use the Storage API for any authorized removal.

## 1. Campus readiness

- An independent platform administrator can provision a named operator in `resourcehub_private.pilot_operators` using a verified profile UUID and a short `until_at`. Never assign this to an applicant to approve their own university. No user-facing route grants operator authority.
- Require MFA and open `/operator`. Confirm the registrar, applicant authority and domain using an independent source. Record a reference without copying documents into the note. Confirm support contact, review days and staff coverage in `/institution/pilot`.
- Before broad enforcement, enroll two authorized administrators, verify separate backup access and rehearse loss of one factor. Test both domain enrollment and a verified roster exception. Both need institutional approval.
- Get the lab's permission to publish an instrument, images, rates, hours, safety and training rules. Keep unrelated listings unchanged. Independently verify the second institution. Obtain agreement on cancellations, liability, training, endorsement and partner rates.
- Run home, visiting and independent researcher journeys with consenting users. Include a refusal, repair, reschedule, inspection and final return. Log interventions. Synthetic tests do not certify real institutions.

## 2. Booking accuracy

Check two separate grant windows, missing dates, weekly expiration, midnight IST, combined identities, a changed price, partnership revocation and return after access loss. A changed quote rolls back the submission. Recheck pricing and consent before retrying. Review affected reservations from the student and manager queues.

## 3. Applications

Check private drafts, interrupted uploads, resubmission, corrected visits requiring fresh endorsement, withdrawal, renewal, one appeal within 14 days and an independent decision. The existing scheduled worker sends expiry reminders. Confirm links with an account that has multiple campuses.

## 4. Discovery and accessibility

Curate aliases in use cases and enter preparation notes beginning with “Sample prep” followed by a colon. Test eligibility, training, research and partner filters with an IST date. Compare personal prices and openings after signing in. Test reduced motion, keyboard focus and 200% text. Perform VoiceOver and TalkBack checks on actual hardware before calling the pilot accessible.

## 5. Lab operations

Group tagged listings with a common manager, category, campus and pool name. The system reserves specific units atomically at booking time. The manager verifies each tagged unit at collection using its QR destination or manual search. Check inspection expiry, independent renewal, setup buffers, damaged-unit holds and an appeal within seven days of a missed pickup. Verify ranked preferences after maintenance and confirm any changed price or equipment.

## 6. Identity and administration

Enable `NEXT_PUBLIC_CAMPUS_SSO=true` only after configuring the university's Supabase SAML provider, stable persistent subject and approved domains. Test a renamed address, an alias and a deprovisioned account with the university. Authorization uses the Auth UUID and approved membership. Do not infer authorization or merge accounts by email alias. Use roster preview before changes. Removing a roster row alone does not suspend a member.

A reviewer must be an active staff member. Assign a department and dates for up to 90 days. A recommendation at `/reviews` does not approve access. Review the campus history and private pilot audit log. Privacy downloads exclude signed links, document paths and private operator notes.

## 7. Projects and costs

ORCID is self-reported with check-digit validation. Verified identity requires provider credentials and consent. Invitations appear in Projects for the verified address. Active campus managers and administrators need MFA to endorse. Project membership grants no equipment rights. Statements use accepted hourly rates and recorded checkout-to-return time. Review missing rates and adjustments before relying on any total. No payment, tax invoice or settlement is issued. Finance must approve cost centres, rounding, refunds, tax, cancellations and billing authority before any live billing pilot.

## 8. Reliability

Follow [performance and delivery instructions](PERFORMANCE.md). Collect field samples with consent. Verify short offers on real devices separately from provider receipts. Compare restored booking, resource, application, membership, schedule and file counts, object checksums and effective role grants. Record elapsed time and missing records. A small isolated restore does not predict production recovery time.
