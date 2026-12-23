# ResourceHub security and rollout

Codeverse-Hackathon → ResourceHUB records 23 migrations. The latest is
`20261223160842_india_and_manager_deletion`. The migration suite passed
358 assertions across 12 files on disposable Supabase. The separate
administrator concurrency test also passed. See the [operations guide](OPERATIONS_RELEASE.md).

- Listing deletion runs through an authenticated invoker RPC. Its private
  helper checks ownership and current membership, takes the booking retirement
  lock and preserves historical records. Direct delete privileges remain revoked.
  After commit, Storage permits only the deleting manager to clear the selected
  photo IDs for ten minutes. Expired permissions are pruned on the next deletion.
  Storage failures produce a warning. An administrator should check for remaining
  objects under the retired UUID and use the Storage API to remove them.
- Public image downloads still use bucket URLs. Anonymous clients do not need
  permission to list storage metadata. Access to submitted handover and
  incident evidence uses the stored object paths. Both evidence buckets are private.
- The weekly schedule accepts a single listing and up to seven days per call.
  The public function runs as the caller. The private helper checks active
  student membership and returns only dates, lab time zone, times and states.
  Signed-out visitors cannot execute the function. Booking table grants and
  row policies are unchanged.
- The booking trigger is enabled. The waiting-list RPC includes status and is
  executable by authenticated clients only among application users. The
  private notification event ledger has RLS enabled.
- All tables in `public` and `resourcehub_private` have RLS. Sixteen lack
  row policies and deny direct access by default for ordinary users.
  In the public schema, anonymous callers may execute one security-definer
  function, `get_public_landing_stats`. Authenticated callers may execute 36
  such signatures. Review these grants and the authorization checks inside
  each function whenever changing them. Catalogue search runs as the caller.
  The expiry worker is restricted to the service role among application roles.
- Hosted Auth requires email confirmation. Supabase [leaked password
  protection](https://supabase.com/docs/guides/auth/password-security)
  requires Pro or higher. The project uses Free. Check the redirect allowlist
  for `https://resourcehub-delta.vercel.app/auth/callback` when changing Auth.
- The [notification scheduler](../supabase/operations/accountability-scheduler.md)
  was active at rollout. A successful scheduler response does not establish
  successful delivery to a mailbox or browser.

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

Local integration tests used disposable identities and private storage.
External email and push delivery, hosted identity providers and manual
assistive technology checks remain unverified.
