# Campus workflows

These workflows require the campus discovery, planner and equipment safety migrations in that order on top of the campus pilot schema. Test each on an isolated Supabase instance. The directory and listing pages are public. The remaining workflows use a signed-in session, current institutional roles and server-side checks.

## Set up a university

1. A university representative submits the registration from **Universities**. A platform operator verifies the domain and the registrar independently. Existing universities can use the same operator review for a missing domain.
2. A campus administrator with two-step verification opens `/institution/onboarding`. Add departments and a support address, check staff coverage and booking rules, and publish a tagline, accent and optional entrance coordinates. Keep private locations off the map.
3. Import up to 500 students per CSV using the enrollment template. Review duplicate emails and IDs, download the validation report when needed, and preview changes before saving. Use the final enrollment date for graduation. Check **Academic years and renewals** for approved grants or roster entries expiring within 30 days. A roster entry and an approved grant have separate lifetimes.
4. Create an invitation for a rostered student or a resource manager. Copy it and share it privately. After signing in with the verified matching email, the recipient reopens the link and submits for campus review. Links expire after seven days. A replacement revokes the previous link for that address and role. Approval remains with the university.
5. Publish verified lab profiles within each department. Map listed equipment to labs with testing methods, sample requirements and precision. Removing a lab removes its published capabilities and preserves its listings. Check the public page at `/universities/{slug}` and the launch checklist.

## Find a lab and reserve a session

- Open **Explore**, then **Find a lab by experiment, sample or precision**. The `/discover` search scores matching words and related testing methods. A suggestion needs confirmation from the lab. The filters narrow compatible sample, method, precision and applicant type.
- Choose a starting university to compare straight-line distances between published locations. **Universities** loads OpenStreetMap after campus selection. Signed-in users can check a one-hour opening and a personal quote. Refresh the resource page before committing.
- In `/student/planner`, choose equipment from one university and optionally save a reusable bundle. The maximum is four resources, subject to any lower campus limits. Set a duration, daily time window and a gap before and after bookings at other universities. Set the gap yourself based on travel needs.
- Search by day, week or month, up to 31 days. Select a calendar day to see start times. Drag across dates with a mouse to narrow the range or edit the date fields and search again. Choose a start, review the quote for each item, describe the experiment and confirm the safety requirements.
- Submission is atomic and repeat requests with the same key return the original tickets. Managers decide each request individually. Check every decision before travelling.
- When no time fits, save a one-time alert. The existing notification scheduler checks up to 12 plans per run in round-robin order. It must be running for alerts to arrive. The alert reserves no equipment. After a match the saved item becomes a reusable bundle. Each user can keep 20 bundles and alerts.

## Maintain equipment and verify training

- In `/equipment`, the owning manager records purchase and warranty details, a preventive service interval, and consumable counts with reorder thresholds. Counts are checked against the current revision. Hours accrue from returned loans. Once enabled, the usage interval can be shortened only.
- A due interval puts the unit under maintenance and invokes existing disruption and priority workflows. An owner or campus administrator assigns a resource manager as technician. The technician reports work and cost. A different authorized reviewer with two-step verification clears the interval after handovers are complete. A work order alone does not schedule downtime. Existing damage, inspection and repair holds remain separate.
- Retirement is permanent and preserves records. Resolve active sessions, incidents, waiting lists, service and handovers first. For temporary changes use maintenance or archiving.
- In `/training`, publish a versioned procedure with a short question and optional HTTPS video after recording training and safety instructions. Publication makes practical verification mandatory. Each new revision requires a fresh quiz and acknowledgement. The equipment owner verifies the practical assessment and sets expiry within two years.
- Campus administrators can recognize an equivalent practical qualification from an active partner university. The home qualification must be current. Local safety acknowledgements, booking permissions and the session-end expiry check still apply.
- Urgent hazard reports create critical incidents and alert responsible staff in the app. Move to safety and call **112** in India for emergency assistance. The app cannot dispatch emergency services.

## Regression checks

Run the campus discovery, planner and equipment safety pgTAP suites plus the existing grant, reservation, maintenance and handover tests. Also run the Node tests for roster parsing, recommendations, distance and planner dates. Verify pilot permissions separately with an administrator, manager and student before onboarding real participants.
