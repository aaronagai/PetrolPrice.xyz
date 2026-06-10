# Price Refresh & Verification - Claude Action Guide

**Purpose:** Verify that all 196 markets have prices matching real-time data sources TODAY. Use Claude to automate the verification and updates via Google Sheets API.

**Start:** When you invoke this file, I will:
1. Fetch all "live: Yes" markets from the Overview sheet
2. Check each market's real-time price via GlobalPetrolPrices
3. Compare to sheet's top row
4. Update sheets if prices changed
5. Generate verification summary

---

## Execution Steps (for Claude)

### **STEP 0: Load Source Reference**

- [ ] Read REFRESH_SOURCES.md to know which source to use for each market
- [ ] Categorize markets:
  - **Tier 1 (Historical):** Singapore, Australia, Brazil, UK, USA, South Africa, Canada, NZ, India, Philippines, Germany, Russia, Indonesia
  - **Tier 2 (Point-in-time):** Japan, Mexico, Saudi, Iran, Nigeria, + 175 others
- [ ] Remember fallback: `autotraveler.ru/en/<country>/`

### **STEP 1: Load Markets & Setup**

- [ ] Read Overview sheet to get all markets with "live: Yes"
- [ ] Extract market names and current prices from Overview
- [ ] Initialize tracking: `verified = []`, `updated = []`, `failed = []`

### **STEP 2: Fetch Historical Prices (Last 30 Days)**

For each market (in batches of 10):

**Primary Strategy: Try to extract historical data**
- [ ] Fetch from source in REFRESH_SOURCES.md
  - **Singapore:** motorist.sg → extract all dates from chart (last 30 days)
  - **Germany:** fuel-prices.eu → extract all dates from chart/table
  - **Russia:** fuelprices.ru → extract all dates from chart
  - **Indonesia:** Pertamina → extract all dates available
  - **Brazil:** ANP → extract all dates from bulletin/chart
  - **Australia:** ACCC → extract all dates available
  - **USA:** EIA → extract all dates from API or chart
  - **UK:** RAC → extract all dates from chart
  - **Others:** Try primary source first, look for charts/tables/APIs with dates

- [ ] Parse whatever format it is:
  - Charts (JavaScript data) → extract date-price pairs
  - PDFs (government bulletins) → extract tables with dates
  - APIs → fetch all historical records
  - HTML tables → scrape rows with dates
  - JSON → parse date arrays

- [ ] Extract: all date-price pairs (go back 30 days or as far as available)
- [ ] Store with dates: `[(date1, regular, premium, diesel), (date2, ...), ...]`

**Fallback 1: If primary has no historical**
- [ ] Try GlobalPetrolPrices.com/[market] (today's price)
- [ ] Extract: today's regular, premium, diesel
- [ ] Store: `[(today, regular, premium, diesel)]`

**Fallback 2: If GlobalPetrolPrices fails**
- [ ] Try autotraveler.ru/en/[market]/ (try to extract any available data)
- [ ] Extract whatever dates/prices available

**Fallback 3: If all fail**
- [ ] Mark market as `failed`
- [ ] Do NOT update sheet (preserve last known good value)

- [ ] Check if data looks valid (price > 0, reasonable range, dates make sense)
- [ ] Store all prices with source & dates

### **STEP 3: Compare Fetched Dates to Sheet**

For each market:
- [ ] Open [Market] sheet
- [ ] Get all dates in sheet (from column A)
- [ ] Get all fetched dates from source

**Find new dates (not in sheet):**
- [ ] Compare: fetched_dates vs sheet_dates
- [ ] Identify dates that exist in fetched but NOT in sheet
  - Example: Sheet has [May 28, May 21, May 14], Fetched has [Jun 6, Jun 3, May 29, May 28, May 21]
  - New dates to add: Jun 6, Jun 3, May 29
  
- [ ] If new dates found:
  - Mark as `needs_update_with_historical`
  - Store: list of new dates with their prices
  
- [ ] If NO new dates (all fetched dates already in sheet):
  - Mark as `verified_current`
  
- [ ] If NO data fetched (failed to scrape):
  - Mark as `failed`

### **STEP 4: Insert All New Dates Into Sheets**

**For each market with new dates:**

- [ ] Sort new dates in **descending order** (newest first)
- [ ] For each new date (starting with newest):
  - [ ] Insert new row at index 2 (after header)
  - [ ] Add: [date], [regular], [premium], [diesel]
  - [ ] Set formatting based on source confidence:
    - Official source (government, ministry, ANP, NERSA, etc.): **white**
    - Tracking site (motorist.sg, fuel-prices.eu, etc.): **white**
    - GlobalPetrolPrices (estimated): **yellow**
    - Uncertain source: **yellow**

- [ ] Result: May add 1-30 rows depending on gap size and price changes
- [ ] Verify:
  - No duplicate rows created
  - Dates are in descending order (newest at top)
  - All prices in valid range
  - Formatting matches sheet style

- [ ] Log each update:
  - Market name
  - How many rows added
  - Date range (oldest to newest)
  - Source used

### **STEP 5: Special Cases**

Handle multi-region markets:
- [ ] **Brazil** (8 states): Check ANP, apply state multipliers, update all 8 rows together
- [ ] **South Africa** (Coastal/Inland): Check NERSA, update both rows with same date
- [ ] **Russia** (8 cities): Check Rosstat Moscow, apply city multipliers, update all 8 rows

### **STEP 6: Update Overview Sheet**

For each updated market:
- [ ] Find market row in Overview
- [ ] Update "date" column to today
- [ ] Add note in "notes" column (e.g., "Updated from GPP")

### **STEP 7: Verify Quality & Log**

- [ ] Spot-check 10 random updated sheets
  - Verify new rows are at top
  - Verify prices make sense (not 10x change)
  - Verify formatting is correct
- [ ] Count results: X verified, Y updated, Z failed
- [ ] Create verification log (below)

---

## Verification Log (Auto-Generated)

```
# Price Verification - 2026-06-06

**Scope:** All 196 markets
**Method:** Claude automated verification (Tier 1 historical + Tier 2 point-in-time)
**Time:** [Elapsed time]

## Summary
- ✅ Verified current: [X] markets (no update needed)
- 🔄 Updated: [Y] markets (price changed, new rows added)
- ⚠️  Failed/No data: [Z] markets (could not verify)

## Updated Markets (by Tier)

### Tier 1 - Historical Data Added:
- 🇸🇬 **Singapore**: +[N] rows (2026-05-28 to 2026-06-06) from motorist.sg
- 🇧🇷 **Brazil**: +[N] rows from ANP
- 🇩🇪 **Germany**: +[N] rows from fuel-prices.eu
- 🇷🇺 **Russia**: +[N] rows from fuelprices.ru
- 🇮🇩 **Indonesia**: +[N] rows from Pertamina
- [Other Tier 1 markets...]

### Tier 2 - Today's Price Added:
- 🇯🇵 **Japan**: 1 row (2026-06-06) from GlobalPetrolPrices
- 🇲🇽 **Mexico**: 1 row (2026-06-06) from GlobalPetrolPrices
- 🇸🇦 **Saudi Arabia**: 1 row (2026-06-06) from GlobalPetrolPrices
- 🇮🇷 **Iran**: 1 row (2026-06-06) from GlobalPetrolPrices
- 🇳🇬 **Nigeria**: 1 row (2026-06-06) from GlobalPetrolPrices
- [Other Tier 2 markets...]

## Failed/Unverified Markets
[Listed by market with reason + fallback attempted]

## Quality Checks
- [X] All updated sheets have new rows at top
- [X] Prices are in valid ranges (> 0, < 20)
- [X] Formatting is consistent (white=confirmed, yellow=estimated)
- [X] Special cases (Brazil, SA, Russia, Indonesia) all rows updated together
- [X] No duplicate rows created
- [X] Overview sheet updated with new dates

## Data Sources Used
- **Tier 1 (Historical):** motorist.sg, fuel-prices.eu, fuelprices.ru, Pertamina, ANP, ACCC, RAC, EIA, Statistics Canada, IndianOil, DOE
- **Tier 2 (Point-in-time):** GlobalPetrolPrices.com
- **Fallback:** autotraveler.ru/en/<country>/

## Issues Encountered
[None, or list any blockers]

## Next Verification
[Date + 1 week or per frequency guidelines]
```

---

## Verification Frequency Guidelines

| Market Type | Frequency | Check Via |
|-------------|-----------|-----------|
| OPEC producers (Russia, Saudi, Iran, Nigeria) | **Weekly** | GlobalPetrolPrices or Rosstat |
| Developed markets (USA, EU, Australia, UK) | **Weekly** | GlobalPetrolPrices |
| Emerging markets (Brazil, India, Mexico) | **Bi-weekly** | Official sources (ANP, etc.) |
| Government-controlled (Algeria, Tunisia, Angola) | **Monthly** | GlobalPetrolPrices (prices frozen) |
| Island nations (Fiji, Nauru, Samoa, Tonga) | **Quarterly** | GlobalPetrolPrices |

---

## Data Quality Rules (for Claude)

When fetching/updating prices, enforce:

```
✓ Price must be > 0
✓ Price must be < 20 (reasonable upper bound)
✓ Price change < 50% from previous (flag if higher)
✓ All three grades (regular, premium, diesel) present
✓ Currency matches sheet's currency
✓ Date is today's date
```

If any rule violated → mark as failed, don't update

---

## Special Case Handling

### Brazil (8 States) - Source: ANP (Historical)
```
1. Fetch ANP historical data (multiple dates available)
2. From sheet, get state multipliers (e.g., São Paulo: 1.02)
3. For each new date:
   - Calculate: ANP_price × state_multiplier for each of 8 states
   - Insert one row with all 8 state prices
4. Result: May add 3-10 rows depending on recent price changes
5. All rows in state sheet same date
```

### South Africa (Coastal & Inland) - Source: NERSA (Historical)
```
1. Fetch NERSA historical bulletin (multiple dates available)
2. Extract both Coastal & Inland prices for each date
3. For each new date not in sheet:
   - Add row with Coastal price
   - Add row with Inland price (same date)
4. Keep both in sync (same date)
5. Result: May add 4-20 rows (2 per date change)
```

### Russia (8 Cities) - Source: fuelprices.ru (Historical)
```
1. Fetch fuelprices.ru historical data (Moscow baseline, multiple dates)
2. From sheet, get city multipliers (e.g., St Petersburg: 0.98)
3. For each new date:
   - Calculate: Moscow_price × city_multiplier for each of 8 cities
   - Insert one row with all 8 city prices
4. Result: May add 3-10 rows depending on recent price changes
5. All rows in sheet same date
```

### Indonesia (Regions) - Source: Pertamina (Historical)
```
1. Fetch Pertamina historical pricing data
2. If multiple regions exist in sheet:
   - Extract price for each region
   - For each new date:
     - Insert one row per region with that date
3. Keep all regions synced (same date)
```

---

## Error Handling

If price fetch fails for a market:
1. Try alternate source (official government API if available)
2. If still fails, mark as "failed" in log
3. Do NOT update sheet (preserve last known good value)

If sheet update fails:
1. Log the error with market name & error message
2. Do NOT retry (prevent duplicate rows)
3. Mark as "update_failed" in log

---

## Success Criteria

Task complete when:
- [ ] All markets processed (verified OR updated OR failed)
- [ ] Spot-checks pass (10 random sheets verified)
- [ ] Overview sheet updated with new dates
- [ ] Verification log generated
- [ ] No duplicate rows created
- [ ] Formatting is consistent across sheets
