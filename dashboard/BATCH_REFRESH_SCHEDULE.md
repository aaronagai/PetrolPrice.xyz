# PetrolPrice Batch Refresh Schedule

## Automated Refreshes

### 🔴 **BATCH 1: AD-HOC/VOLATILE**
- **Schedule**: Mon/Wed/Fri at 6:00 AM SGT
- **Countries**: Singapore, Thailand, South Korea (3)
- **Agent**: `com.petrolprice.batch1`
- **Log**: `/Users/aaronnagai/Library/Logs/petrolprice-batch1.log`
- **Why**: Free-market pricing, multiple times weekly changes

### 🟠 **BATCH 2: WEEKLY OFFICIAL**
- **Schedule**: Tuesday at 3:00 AM SGT
- **Countries**: Philippines, Taiwan, Hong Kong, USA, Canada, Brazil, Australia, UK, Germany, New Zealand, + 50+ EU/GlobalPetrolPrices sources (70+)
- **Agent**: `com.petrolprice.batch2`
- **Log**: `/Users/aaronnagai/Library/Logs/petrolprice-batch2.log`
- **Why**: Official weekly releases (EC Oil Bulletin Tuesdays, EIA Tuesdays)

### 🟡 **BATCH 3: BI-WEEKLY**
- **Schedule**: 1st & 16th of month at 6:00 AM SGT
- **Countries**: Pakistan (1)
- **Agent**: `com.petrolprice.batch3`
- **Log**: `/Users/aaronnagai/Library/Logs/petrolprice-batch3.log`
- **Why**: OGRA fixed update dates (1st & 16th)

### 🟢 **BATCH 4: MONTHLY**
- **Schedule**: 1st of month at 6:00 AM SGT
- **Countries**: Indonesia, China, Russia, India, Mexico, Saudi Arabia, UAE, + African/island nations (100+)
- **Agent**: `com.petrolprice.batch4`
- **Log**: `/Users/aaronnagai/Library/Logs/petrolprice-batch4.log`
- **Why**: Monthly price updates, government-fixed markets

## Manual Refresh

To manually refresh a specific batch:
```bash
/Users/aaronnagai/Library/Mobile\ Documents/com~apple~CloudDocs/PetrolPrice/Dashboard/run_sync.sh [1-4]
```

Or to refresh all markets:
```bash
/Users/aaronnagai/Library/Mobile\ Documents/com~apple~CloudDocs/PetrolPrice/Dashboard/run_sync.sh
```

## Monitor Logs

```bash
# Watch Batch 1 in real-time
tail -f /Users/aaronnagai/Library/Logs/petrolprice-batch1.log

# Check all batch logs
ls -lh /Users/aaronnagai/Library/Logs/petrolprice-*.log
```

## Agent Management

```bash
# Check if agents are loaded
launchctl list | grep com.petrolprice.batch

# Unload all batch agents
launchctl unload ~/Library/LaunchAgents/com.petrolprice.batch*.plist

# Load all batch agents
launchctl load ~/Library/LaunchAgents/com.petrolprice.batch*.plist
```

---

**Created**: 2026-06-07
**Refresh Strategy**: Market-based (actual price change frequency, not data source update frequency)
**Total Markets**: 196+
**Refresh Scripts**: `pp-refresh.py` (live data fetching)
