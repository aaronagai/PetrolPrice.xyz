# PetrolPrice.xyz — agent notes

## Skill routing

When the user's request matches an available skill, invoke it via the Skill tool. When in doubt, invoke the skill.

Key routing rules:

- Product ideas/brainstorming → invoke /office-hours
- Strategy/scope → invoke /plan-ceo-review
- Architecture → invoke /plan-eng-review
- Design system/plan review → invoke /design-consultation or /plan-design-review
- Full review pipeline → invoke /autoplan
- Bugs/errors → invoke /investigate
- QA/testing site behavior → invoke /qa or /qa-only
- Code review/diff check → invoke /review
- Visual polish → invoke /design-review
- Ship/deploy/PR → invoke /ship or /land-and-deploy
- Save progress → invoke /context-save
- Resume context → invoke /context-restore

## Deploy Configuration (configured by /setup-deploy)

- Platform: Vercel
- Production URL: https://petrolprice.xyz
- Deploy workflow: auto-deploy on push to `main` (Vercel GitHub integration)
- Deploy status command: HTTP health check
- Merge method: squash
- Project type: web app (static site + serverless functions under `api/`)
- Post-deploy health check: https://petrolprice.xyz/dashboard

### Custom deploy hooks

- Pre-merge: `node scripts/minify-assets.js` (optional; run before shipping asset changes)
- Deploy trigger: automatic on push to `main`
- Deploy status: poll production URL until HTTP 200
- Health check: `curl -sf https://petrolprice.xyz/dashboard`

### Staging

- Preview deploys: Vercel preview URL on each open PR (see PR checks)
