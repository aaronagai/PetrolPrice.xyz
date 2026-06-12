# Price Refresh Sources - Market Reference

**Last Updated:** 2026-06-13

---

## Implemented in pp-refresh.py (dedicated sources, GPP fallback)

These are wired into the pipeline today. Anything not listed uses
GlobalPetrolPrices (local currency) directly.

| Market(s) | Source | Cadence | Notes |
|-----------|--------|---------|-------|
| 21 euro-area EU markets (AT BE BG HR CY EE FI FR DE EL IE IT LV LT LU MT NL PT SK SI ES) | EU Weekly Oil Bulletin (with taxes) | Weekly (Mon) | EUR/1000 l -> EUR/l; one download covers all |
| 6 non-euro EU markets (CZ DK HU PL RO SE) | EU Weekly Oil Bulletin + ECB daily FX | Weekly (Mon) | Bulletin EUR converted to the sheet's national currency |
| UK | gov.uk weekly road fuel prices CSV | Weekly | ULSP/ULSD pence/l -> GBP/l |
| USA | AAA national average | Daily (1% min-change gate) | USD/gallon, sheet-native unit |
| Canada | CAA national average | Daily (1% min-change gate) | cents/l -> CAD/l, regular only (diesel rides the gas ratio) |
| Singapore | motorist.sg | On change | Per-provider 92/95/98/diesel; change date from chart |
| Indonesia | Katadata | On change | Pertamina grades, Jakarta + derived provinces |

Probed and rejected (2026-06-13): IOCL India (JS-rendered), fuelprices.ru and
benzin-price.ru (dead), goodreturns.in (403), ANP Brazil (only raw semiannual
station CSVs), MBIE NZ (no stable file link). Those markets stay on GPP.

---

## Candidate Sources by Market (not yet implemented)

### **Tier 1: Historical Data Available** (Daily/Weekly)

| Market | Primary Source | Type | Historical | Notes |
|--------|---|---|---|---|
| **Singapore** | motorist.sg | Chart scrape | ✅ Daily | Multiple brands (Caltex, Esso, Shell, Sinopec, SPC) |
| **Australia** | ACCC | Official API | ✅ Weekly | accc.gov.au petrol prices |
| **Brazil** | ANP | Official bulletin | ✅ Daily | Agência Nacional do Petróleo |
| **UK** | RAC Fuel Watch | Chart | ✅ Weekly | racfoundation.org fuel watch |
| **USA** | EIA | API/Data | ✅ Weekly | eia.gov (requires API key) |
| **South Africa** | NERSA | Bulletin | ✅ Weekly | Weekly price reports |
| **Canada** | Statistics Canada | Official | ✅ Weekly | statcan.gc.ca |
| **New Zealand** | Fuel tracking | Chart | ✅ Weekly | Energy.govt.nz or fuel tracking sites |
| **India** | IndianOil | Official | ✅ Daily | iocl.com or petrol price tracker |
| **Philippines** | DOE | Official | ✅ Daily | Department of Energy |
| **Germany** | fuel-prices.eu | Chart/API | ✅ Daily | Comprehensive EU fuel data |
| **Russia** | fuelprices.ru | Chart | ✅ Daily | Daily price tracking |
| **Indonesia** | Pertamina | Official | ✅ Daily | pertamina.com official pricing |

---

### **Tier 2: Point-in-Time Only** (Today's price only)

| Market | Primary Source | Type | Notes |
|--------|---|---|---|
| Japan | GlobalPetrolPrices | Scrape | No historical, use fallback if needed |
| Mexico | GlobalPetrolPrices | Scrape | No historical, use fallback if needed |
| Saudi Arabia | GlobalPetrolPrices | Scrape | No historical, use fallback if needed |
| Iran | GlobalPetrolPrices | Scrape | No historical, use fallback if needed |
| Nigeria | GlobalPetrolPrices | Scrape | No historical, use fallback if needed |
| **Other 175+ markets** | GlobalPetrolPrices | Scrape | Default for all others |

---

## Fallback Sources (If Primary Fails)

**For all markets:** `autotraveler.ru/en/<country>/` — Good for trend context when primary has gaps

Example fallback URLs:
```
autotraveler.ru/en/japan/fuel-prices
autotraveler.ru/en/mexico/fuel-prices
autotraveler.ru/en/saudi-arabia/fuel-prices
```

---

## Fetch Strategy

### **Step 1: Determine Market Type**
```
If market in Tier 1 (Historical) → Use primary source + extract historical dates
If market in Tier 2 (Point-in-time) → Use GlobalPetrolPrices
If fetch fails → Try fallback (autotraveler.ru)
```

### **Step 2: For Historical Sources**
- Extract all available date-price pairs (last 30 days)
- Compare to sheet's top row date
- Add rows for all dates with price changes

### **Step 3: For Point-in-Time Sources**
- Fetch today's price only
- Compare to sheet's top row
- Add one row if changed

### **Step 4: If Primary Fails**
- Try fallback (autotraveler.ru)
- If that fails → mark as "no data" (don't update sheet)

---

## Quality Rules

```
✓ Price must be > 0
✓ Price must be < 20 (reasonable upper bound)
✓ Price change < 50% from previous (flag if anomaly)
✓ All three grades (regular, premium, diesel) when available
✓ Currency matches sheet's currency
✓ Date is valid (not future date)
```

---

## Special Cases (Multiple grades/regions)

### Brazil (8 States with ANP)
- Fetch ANP national average
- Apply state multipliers from sheet
- Update all 8 states together

### South Africa (Coastal & Inland from NERSA)
- Fetch both coastal & inland from NERSA
- Update both rows together if any changed

### Russia (8 Cities from fuelprices.ru or Rosstat)
- Fetch Moscow baseline price
- Apply city multipliers
- Update all 8 cities together

---

## Manual Source Discovery

If a market's source is unknown and not in this list:

1. Google: "[Country] official fuel price tracker"
2. Check: Ministry of Energy / Petroleum official site
3. Check: National oil company website
4. Fallback: autotraveler.ru/en/[country]/
5. Default: GlobalPetrolPrices

Then update this file with the new source.
