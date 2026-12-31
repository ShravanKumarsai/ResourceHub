# ResourceHub recovery drill

The **Isolated recovery drill** workflow runs weekly on Sunday at 02:42 UTC (08:12 IST), on manual dispatch and on changes to migrations or the drill on main and codex branches. It starts an ephemeral local Supabase CLI stack with the repository migrations. It needs no hosted project credentials. Use **Actions → Isolated recovery drill → Run workflow** to repeat it.

The script requires a GitHub Actions runner, the expected local project container and the CLI's loopback API. It checks that the initial campus and user tables are empty. It creates one inactive synthetic campus and a random 32 KiB private object. The campus support address carries the SHA-256 digest for cross-checking the two backups.

The job takes an in-memory PostgreSQL archive of the application, authentication and storage schemas and a separate copy of the object's bytes. It restores the archive to a new database in the same disposable cluster. It checks a trigger-created IST settings row, anonymous row visibility, a booking RPC privilege and storage metadata. It also uploads the backed-up bytes to a different private bucket through the local Storage API. A fresh download must match the stored digest and size. An anonymous download must receive an HTTP denial. Network failures fail the job.

The run summary gives the duration from starting the database restore through verification. Temporary database, fixture and buckets are removed at the end. The job always requests a CLI stack shutdown without backups. No dump, file bytes or secrets are uploaded as artifacts.

## Scope and failure response

This checks recovery of synthetic data on the current schema. The bucket readback uses the source stack's local Storage API. It does not measure production recovery time, test hosted backup availability or prove that production Storage file bytes have independent backups. Production recovery planning still needs separately protected object backups, off-site database copies, access reviews and a restore into an authorized isolated environment.

If this job fails, inspect the first failing step and its PostgreSQL or Storage status. Investigate changes to prerequisites, grants, extension dependencies, schema or object policies. Rerun the drill on an empty runner after the fix. Keep production URLs, dumps and credentials out of the workflow.
