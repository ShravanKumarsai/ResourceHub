# ResourceHub security and rollout

Codeverse-Hackathon → ResourceHUB records all 18 migrations, including
`20261222124815_scope_evidence_access` and `20261222124837_waiting_list_offers`.
The two migrations passed the 291 database assertions both with and without
the original storage listing policy. The administrator concurrency test also passed.

- Public image downloads still use bucket URLs. Anonymous clients do not need
  permission to list storage metadata. Access to submitted handover and
  incident evidence uses the stored object paths. Both evidence buckets are private.
- The booking trigger is enabled. The waiting-list RPC includes status and is
  executable by authenticated clients only among application users. The
  private notification event ledger has RLS enabled.
- All public tables have RLS. Security Advisor reports eleven tables with
  no row policy, one anonymous privileged statistics function and 29
  authenticated privileged function signatures. The policy-free tables deny
  direct access by default. Review grants when changing these functions.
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

The database suite runs with disposable Postgres and compatible Auth and Storage tables. Full hosted account, object storage, email and push workflows still need staging verification.
