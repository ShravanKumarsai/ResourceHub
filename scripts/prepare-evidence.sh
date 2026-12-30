#!/usr/bin/env bash
# For ephemeral GitHub-hosted Ubuntu runners only. Never invoke Docker on evidence.
set -euo pipefail
[[ "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
sudo apt-get update -qq
sudo apt-get install -qy --no-install-recommends clamav clamav-freshclam
sudo systemctl stop clamav-freshclam.service
# Shared runner IPs can be rate-limited by the signature CDN. Only use the
# official image's signed database files as a fallback, never its executables.
if ! sudo timeout 150 freshclam --stdout --quiet; then
  echo 'Using the official ClamAV image for signature data.'
  docker pull --quiet clamav/clamav:stable
  image=$(docker create clamav/clamav:stable)
  trap 'docker rm -v "$image" >/dev/null' EXIT
  db=$(mktemp -d)
  docker cp "$image:/var/lib/clamav/." "$db"
  for name in main daily bytecode; do
    test -f "$db/$name.cvd" && test ! -L "$db/$name.cvd"
    sudo install -m 0644 "$db/$name.cvd" "/var/lib/clamav/$name.cvd"
  done
fi
clamscan --version
