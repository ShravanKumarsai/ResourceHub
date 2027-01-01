# Connected campus release

## What changes

| Area | What to check |
| --- | --- |
| Sign-in | Follow a private project or booking link in a new browser. Password sign-in, provider callback and authenticator verification preserve an allowlisted destination. The destination never grants access. |
| Navigation | Use the four groups in the student sidebar. More on a phone includes membership, collection and incident links. Switch workspace through the account menu. Only current roles are eligible. |
| Universities | Filter by city, subject, eligibility and listing status. Compare up to three campuses. Saved campuses stay in this browser, separately for each account. A listed resource may already be booked at a particular time. |
| My applications | Resume independent drafts from Today, check details, then send. A PDF must be attached at submission. A different tab cannot replace a newer draft. The history distinguishes corrections and document replacements. |
| Training | Review mandatory training and upcoming sessions that need clearance. A manager can check a clearance number against the current record. Partner recognition requires the receiving lab's approval. |
| Research | Create a project from an outline, change status and edit the proposal as lead. Only the lead sees prior proposals. Team members see current project details. Changes leave submitted applications intact. Planning totals can include unpriced sessions. |
| Security | Review devices and privacy requests together. Device revocation and the personal export use a 15-minute sign-in window. A refresh does not restart the window. The browser label comes from provider metadata. No IP geolocation lookup is made. |
| Dashboards | Students get direct tasks, countdowns and recently viewed listings. Managers see current inventory and lab queues. Verified administrators see upcoming confirmed demand, expiring visitor grants and mean review times. |
| Interaction | Compare compact and comfortable spacing from the account menu. Check menu state, keyboard operation, phone rotation and reduced motion. |
| Reliability | Updates recheck database permissions, detect stale writes and protect unrelated records. Duplicate draft submissions return the original case. Batch approval reuses the single-session review transaction and the existing audit trail. |

## Deployment order

Apply the migrations from 20270101224008 through 20270101224046 in order before releasing the web build. They extend the existing private functions. Review any reported function mismatch before continuing against a database with local customizations. The original single-draft API retains its reserved key. Preserve the new tables and fields if rolling back the UI.

The web build keeps the existing authenticator enrollment and passkey configuration. To use live alerts, verify that public.notifications has the per-recipient read policy, the table is included in supabase_realtime, and the host serves authenticated WebSockets. Set NEXT_PUBLIC_RESOURCEHUB_LIVE_NOTIFICATIONS=true before building. Otherwise unread totals refresh on focus, on local changes and once a minute in visible tabs.

## Verification on a disposable environment

Run the unit tests, a production build and the SQL regression suite. Use disposable student, manager, administrator and applicant accounts for Playwright. Seed at least two universities in the public directory for the mobile comparison check. The connected-campus, shared-workspace, pilot and network specifications cover private navigation, the application journey, project revisions, training and account isolation. The SQL booking retry test includes both a stale second selection and an eligible pair. The safety tests cover credential invalidation and stale device management.

For hosted verification, test an OAuth callback and an enrolled authenticator with the configured providers. Check that an alert for one account leaves another account's inbox unchanged. Verify actual hardware scrolling separately from browser emulation.
