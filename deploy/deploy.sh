#!/usr/bin/env bash
# Runs on the server: deploys one commit of main, and goes back to the previous one if it does not start.
# GitHub Actions calls it over SSH, with a key that can run nothing else: the commit is then in SSH_ORIGINAL_COMMAND.
set -euo pipefail

start() {
  git checkout --quiet --detach "$1" &&
    docker compose up --detach --build --remove-orphans --wait --wait-timeout 1200
}

# In a function, so that bash has read the whole script before git replaces it.
main() {
  local commit=${1:-${SSH_ORIGINAL_COMMAND:-}} previous
  [[ $commit =~ ^[0-9a-f]{40}$ ]] || { echo "usage: deploy.sh <full commit id>" >&2; exit 2; }
  cd "$(dirname "${BASH_SOURCE[0]}")/.."

  git fetch --quiet origin main
  git merge-base --is-ancestor "$commit" origin/main || { echo "$commit is not on main" >&2; exit 2; }
  previous=$(git rev-parse HEAD)

  if start "$commit"; then
    docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
    docker image prune --force >/dev/null
    echo "deployed $commit"
    return
  fi
  docker compose logs --tail 50 api >&2
  echo "$commit did not start, back to $previous" >&2
  start "$previous"
  exit 1
}

main "$@"
exit
