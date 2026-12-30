# Campus upgrade recovery

This partial snapshot is based on the files visible in the development session before the workspace disconnected. Keep this branch separate from the release. Recover the original working tree on `codex/campus-upgrades` based on `c5e89e87` and compare these files before using them. Prefer the complete working tree if available.

The two Playwright suites describe seven workflows for the upgraded app. They require the new routes and a disposable local Supabase fixture. The two YAML files here preserve the intended changes to `.github/workflows` as inactive text. The recovery workflow requires `scripts/recovery-drill.mjs`. The [upgrade guide](../NETWORK_UPGRADE.md) refers to documentation that is still missing from this snapshot.

## Missing migrations

1. `20261231010000_campus_discovery.sql`
2. `20261231020000_planner.sql`
3. `20261231030000_equipment_safety.sql`
4. `20261231040000_research_finance.sql`
5. `20261231050000_safety_center.sql`
6. `20261231060000_campus_impact.sql`

Recover the original SQL and matching tests for campus discovery, equipment safety, network upgrades, the planner and the governance grants allowlist. Run the full database suite on a clean local stack and check concurrent reservations. Repeat Chromium and WebKit runs with synthetic accounts. The interrupted rerun included maintenance rebooking, navigation in all three workspaces, the mobile header and project link accessibility. The earlier test results apply only to the original workspace.
