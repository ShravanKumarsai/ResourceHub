#!/usr/bin/env bash
# Run only against a disposable local Supabase instance after the concurrency setup.
set -euo pipefail
log=$(mktemp)
trap 'rm -f "$log"' EXIT
summary=${GITHUB_STEP_SUMMARY:-/dev/stdout}
{
  printf '## Database verification\n\n'
  printf 'Supabase CLI `%s` · %d migrations · %d SQL suites\n\n' \
    "$(supabase --version)" "$(find supabase/migrations -name '*.sql' | wc -l)" "$(find supabase/tests -name '*.test.sql' | wc -l)"
  printf 'Latest migration and SHA-256\n\n'
  sha256sum "$(find supabase/migrations -name '*.sql' | sort | tail -1)" | sed 's/^/    /'
} >> "$summary"
status=0
supabase test db 2>&1 | tee "$log" || status=$?
# Keep fixture data and connection strings out of the step summary.
{
  printf '\n'
  grep -E '^(Files=[0-9]+, Tests=[0-9]+|Result: (FAIL|PASS))' "$log" | cut -c1-110 || true
  if ((status==0)); then
    printf '\nVerified privileged function signatures, roles, search paths and table RLS.\n'
  else
    printf '\nDatabase checks failed. Review the failing suite before applying migrations.\n'
  fi
} >> "$summary"
exit "$status"
