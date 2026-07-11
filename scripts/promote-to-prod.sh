#!/usr/bin/env bash
#
# Promote the verified `staging` branch to production (`main`).
#
# Ship step for petrolprice.xyz: fast-forward `main` up to `staging`, push, and let
# Vercel deploy production. Fast-forward (never squash) keeps `main` and `staging` in
# lockstep so the next promotion has nothing to conflict with.
#
# Run only AFTER verifying https://staging.petrolprice.xyz.
#
set -euo pipefail

PROD_URL="https://petrolprice.xyz"

# 1. Must be on `staging` with a clean working tree.
current="$(git rev-parse --abbrev-ref HEAD)"
if [ "$current" != "staging" ]; then
  echo "promote-to-prod: expected to be on 'staging', but on '$current'." >&2
  exit 1
fi
if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "promote-to-prod: working tree is dirty — commit or stash first." >&2
  exit 1
fi

# 2. Fast-forward main → staging.
echo "→ Promoting staging → main (fast-forward)…"
git fetch origin main
git checkout main
git merge --ff-only origin/main
if ! git merge --ff-only staging; then
  echo "promote-to-prod: main has commits that staging lacks." >&2
  echo "  Recover: git checkout staging && git merge main, then re-run this script." >&2
  git checkout staging
  exit 1
fi
git push origin main
git checkout staging

# 3. Production health check.
echo "→ Checking production health…"
if curl -sfL "$PROD_URL/home" >/dev/null; then
  echo "✓ $PROD_URL/home is up."
else
  echo "⚠ $PROD_URL/home did not return 200 yet — Vercel may still be building." >&2
fi

node scripts/sre-probe.mjs || true
echo "✓ Shipped. main == staging."
