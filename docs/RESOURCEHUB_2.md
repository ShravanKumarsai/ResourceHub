# ResourceHub campus release

This branch extends the campus pilot from commit 97bdb80. It contains eight database migrations for ten work areas. Use the application, database and worker changes together. The build alone cannot enable hosted SSO, schedule workers or prove that a campus is ready to accept bookings.

## What changed

| Area | How to check it |
| --- | --- |
| Daily tasks | Start at the student dashboard. Follow an expiring offer, application correction or project deadline. Resume an autosaved application. PDFs are only uploaded on submission. Existing drafts require a deliberate resume or manual replacement. Managers and administrators have their own queues. |
| Discovery | Switch from quick search to Research discovery. Try “microscope tomorrow for 60 minutes near Chennai”. Check the interpreted filters, results, location pins and comparison. Save the filters, request an unlisted instrument or set an alert for a particular instrument and date. Only completed borrowers can rate equipment. |
| Booking | Choose a continuous range by dragging or using the start and duration controls. Eligible borrowers can hold one slot for up to two minutes, with a ten-minute cooldown. A hold expires without making a booking. Invite eligible group members privately. Change the session time and confirm that old invitations expire. Review ranked maintenance alternatives and wait estimates. |
| Lab operations | Open equipment records. Check collection labels, the manual alternative to NFC, room location, service estimates, cost history, calibration details and supply approvals. Compare available custody photos at inspection. Estimates depend on recorded usage. |
| Institutions | Visit University setup and Semester access with a verified domain and staff MFA. Set maximum approval periods and roster requirements by department. Preview selected students before renewal or graduation. Open bookings or a changed roster invalidate the relevant action. |
| Interaction | Collapse sidebar groups, use keyboard navigation and try reduced motion. Swipe left or use the hide button on a notification. Undo or restore it. Hiding never marks a notification read or changes its deadline. |
| Access and performance | Try /lite, /hi and /ta at 320 px. Language links preserve search filters. Listing details retain the original safety instructions. The booking workflow remains in English. Large text and low-data mode apply across the site. |
| Operations | Check the operator safety view using an authorized MFA account. Distinguish the public status page from internal error counts, worker failures and scanner verification. Hourly counters expire on subsequent writes after 30 days. |
| Research | Open an accepted project and create a milestone or reusable protocol. Authorized supervisors may leave feedback. Use a completed linked session for a publication and equipment acknowledgement. Removing a project participant removes notebook access. |
| Adoption | Try /demo in each role, then /status. Open a ticket at /support and choose the recipient before sending. A requester may close and reopen a conversation. Review actual campus activity under Campus readiness. |

## Release sequence

1. Restore a disposable copy of the previous schema and run migrations 20261231060001 through 20261231060008 in filename order. Verify the Supabase Auth schema includes SSO provider and domain tables. Refresh PostgREST schema metadata. Keep the scanner and worker credentials server-side.
2. Run the SQL suite including governance_grants, then the isolated handover fixture and booking contention script. Use separate synthetic accounts for the browser workflows. The handover test consumes its booking and must start with a fresh, current fixture.
3. Run the unit, scanner, production build and browser checks in the repository workflows. Verify the release from student, manager and university admin accounts. Recheck owner, campus and operator MFA boundaries. Do not use production student records for testing.
4. Keep NEXT_PUBLIC_CAMPUS_SSO off until a university has registered its Supabase SAML provider and verified its domains. Test the callback with a university account. SSO establishes identity. Enrollment requires university authorization. Semester imports use CSV. A live SIS feed requires an institution-specific integration.
5. Check scanner control results, cron delivery and backup restoration using the operations runbook. On failure, stop promotion and retain the previous app build. These migrations add tables, triggers and functions, so review active holds and newly written data before a database rollback.

## Verification still needed outside the local stack

Use physical iOS and Android devices for touch, assistive technology and hardware scans. Test device handoff and recovery on a slow network. Collect field timing and enrollment-to-booking conversion from consenting pilot campuses. Confirm delivery with a real provider and verify the hosted scanner with its safe controls. Campus partners must confirm agreements, roles, equipment inventories and support ownership before opening a pilot.
