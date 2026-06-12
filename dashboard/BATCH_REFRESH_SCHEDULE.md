# PetrolPrice Refresh Schedule

**Batches retired 2026-06-13** — every market is refreshed in one daily full run.

## Automated Refresh

### 🌍 DAILY FULL RUN
- **Schedule**: every day at 10:00 SGT
- **Countries**: all `live: Yes` markets in the Overview tab (~194; malaysia excluded — my-fuel API)
- **Agent**: `com.petrolprice.sync` (`~/Library/LaunchAgents/com.petrolprice.sync.plist`)
- **Script**: `run_sync.sh` → `pp-refresh.py` (no argument = all markets)
- **Log**: `/Users/aaronnagai/Library/Logs/petrolprice-sync.log` (+ one summary line per run in `refresh-log.txt`)

Dedicated sources (EU Oil Bulletin, gov.uk, AAA, CAA, motorist.sg, Katadata) are
checked first; GlobalPetrolPrices is the fallback for everything else. Sources
that publish weekly/monthly simply verify as "current" on the days in between —
a daily run does not create extra rows (date-gated, plus a min-change gate on
the daily AAA/CAA averages).

### ☁️ SITE BUNDLE REFRESH
- **Schedule**: daily 06:00 UTC (14:00 SGT), Vercel cron `/api/cron/refresh-prices`
- Rebuilds the KV bundle the site serves, picking up the morning's sheet updates.

## Manual runs

```bash
python3 "~/Library/Application Support/PetrolPrice/dashboard/pp-refresh.py"      # all markets
python3 ".../pp-refresh.py" 1   # legacy batch arg still works for targeted runs
```
