# ResourceHub security and rollout

The connected Codeverse-Hackathon project matches the repository reference. Its history includes the original 16 migrations through accountability_workflow. A read-only public statistics call succeeded. The new SQL changes are staged in Git. Review the live policies, scheduled jobs and function definitions against the migration baseline before deployment. Test on a staging copy, take a backup and apply only missing migrations in order.

- **Evidence access** narrows visibility of staged files, ties manager reads to submitted records and checks active institutions. Verify that a manager can read a submitted file but cannot browse another user's staged upload.
- **Waiting list** creates a trigger, replaces the list RPC to include status and serializes queue updates. Coordinate rollout with the app. Check cancellation, offers and acceptance with two different borrowers.
- Supabase Security Advisor reported RLS without a policy and executable privileged functions for anonymous and authenticated roles. Keep private tables deny-by-default. Review grants individually against the required public statistics and role-checked RPCs. Re-run the advisor after deployment.
- Enable leaked password protection in hosted Auth where supported. Require email verification. Allow the exact HTTPS site URL ending in /auth/callback. Local config does not update hosted settings. Configure the [notification scheduler](../supabase/operations/accountability-scheduler.md) for timely reminders. Vercel's daily job is a fallback.

## Screenshot checklist

The screenshot names risk areas. It does not establish findings in this deployment.

| Items | Controls and scope |
| --- | --- |
| 1, 9–11 | HTTP/2 reset limits, framing, forwarded addresses and cache keys belong to the hosting edge. Confirm provider patching and trusted proxy configuration. The session proxy preserves Supabase cache directives on refresh. |
| 2, 7, 16, 20 | Treat names as display text. Authorize by user UUID, active membership and approved role. Bound searches and notification payloads. Use explicit field validation. |
| 3, 4, 6, 8, 15 | The app uses Supabase Auth. No custom SAML, OAuth token validation, MFA verifier or encrypted token parser was added. Keep unused providers disabled. Verify any future provider's email, expiry and replay policies. |
| 5, 12, 19 | Keep unused GraphQL and realtime surfaces restricted on the hosted project. Audit grants on exposed functions and use invoker rights for public views. Local API configuration cannot change hosted GraphQL limits. |
| 13, 14 | Use platform randomness for request IDs and script nonces. Cron checks use timing-safe comparison. Public key validation rejects secret or service-role client configuration. |
| 17, 18 | Render user content as text. No server XML parser or user-supplied template engine is needed. The app sets a nonce-based script policy, disallows framing and restricts notification destinations. |

The database suite runs with disposable Postgres and compatible Auth and Storage tables. Full hosted account, object storage, email and push workflows still need staging verification.
