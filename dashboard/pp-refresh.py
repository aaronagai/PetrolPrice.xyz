#!/usr/bin/env python3
"""
pp-refresh.py - Automated Price Refresh with Historical Data
Fetches price history for all 196 markets, updates sheets with all new dates found.
Usage: python3 pp-refresh.py [batch_num]
  batch_num: 1=ad-hoc/volatile, 2=weekly, 3=bi-weekly, 4=monthly
  (no arg = run all)
"""

import os
import pickle
import time
import json
import re
import sys
from datetime import datetime, timedelta
from typing import Dict, List, Tuple, Optional
import gspread
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
import requests
from bs4 import BeautifulSoup

SPREADSHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0'
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TOKEN_FILE = os.path.join(BASE_DIR, 'token.pickle')
CREDENTIALS_FILE = os.path.join(BASE_DIR, 'oauth_credentials.json')

SOURCES = {
    'singapore': 'motorist.sg',
    'australia': 'accc',
    'brazil': 'anp',
    'uk': 'rac',
    'usa': 'eia',
    'southafrica': 'nersa',
    'canada': 'statistics_canada',
    'newzealand': 'fuel_tracking',
    'india': 'iocl',
    'philippines': 'doe',
    'germany': 'fuel-prices.eu',
    'russia': 'fuelprices.ru',
    'indonesia': 'pertamina',
}

# ── BATCH DEFINITIONS ──
BATCHES = {
    1: {'name': 'AD-HOC/VOLATILE', 'markets': ['singapore', 'thailand', 'south_korea']},
    2: {'name': 'WEEKLY OFFICIAL', 'markets': ['philippines', 'taiwan', 'hong_kong', 'usa', 'canada', 'brazil', 'australia', 'uk', 'germany', 'new_zealand']},
    3: {'name': 'BI-WEEKLY', 'markets': ['pakistan']},
    4: {'name': 'MONTHLY', 'markets': ['indonesia', 'china', 'russia', 'india', 'mexico', 'saudi_arabia', 'uae']},
}

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
}

def get_sheets_client():
    """Authenticate with Google Sheets."""
    import base64
    import tempfile
    creds = None

    # Try to load from environment variables (for remote execution)
    token_b64 = os.environ.get('GOOGLE_TOKEN_PICKLE')
    creds_json = os.environ.get('GOOGLE_CREDENTIALS_JSON')

    if token_b64:
        # Decode base64 token
        try:
            token_data = base64.b64decode(token_b64)
            with tempfile.NamedTemporaryFile(delete=False) as tmp:
                tmp.write(token_data)
                tmp_path = tmp.name
            with open(tmp_path, 'rb') as f:
                creds = pickle.load(f)
            os.unlink(tmp_path)
        except Exception as e:
            print(f"Failed to load token from env: {e}")

    if creds_json and (not creds or not creds.valid):
        # Use credentials from environment
        try:
            creds_dict = json.loads(creds_json)
            with tempfile.NamedTemporaryFile(mode='w', delete=False, suffix='.json') as tmp:
                json.dump(creds_dict, tmp)
                tmp_path = tmp.name
            flow = InstalledAppFlow.from_client_secrets_file(
                tmp_path,
                ['https://www.googleapis.com/auth/spreadsheets',
                 'https://www.googleapis.com/auth/drive']
            )
            creds = flow.run_local_server(port=0)
            os.unlink(tmp_path)
        except Exception as e:
            print(f"Failed to use credentials from env: {e}")

    # Fallback to local files if env vars not available
    if not token_b64 and os.path.exists(TOKEN_FILE):
        with open(TOKEN_FILE, 'rb') as f:
            creds = pickle.load(f)

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            if not creds_json and os.path.exists(CREDENTIALS_FILE):
                flow = InstalledAppFlow.from_client_secrets_file(
                    CREDENTIALS_FILE,
                    ['https://www.googleapis.com/auth/spreadsheets',
                     'https://www.googleapis.com/auth/drive']
                )
                creds = flow.run_local_server(port=0)

                with open(TOKEN_FILE, 'wb') as f:
                    pickle.dump(creds, f)

    return gspread.authorize(creds)

def fetch_motorist_sg() -> Dict[str, Dict[str, float]]:
    """Fetch Singapore prices from motorist.sg with historical data."""
    try:
        url = 'https://www.motorist.sg/petrol-prices'
        response = requests.get(url, headers=HEADERS, timeout=15)

        # Extract chart data from page
        match = re.search(r'new Chartkick\["LineChart"\]\("chart-1",\s*(\[.*?\])\s*,\s*\{', response.text, re.DOTALL)
        if not match:
            return {}

        chart_data_str = match.group(1)
        chart_data = json.loads(chart_data_str)

        # Get the most recent data (using first brand's data)
        result = {}
        if chart_data and len(chart_data) > 0:
            first_brand = chart_data[0]
            prices_data = first_brand.get('data', [])

            for date_str, price in prices_data[-10:]:  # Last 10 entries
                try:
                    date_obj = datetime.strptime(date_str, '%d %b %y')
                    result[date_obj.strftime('%Y-%m-%d')] = {
                        'regular': price,
                        'premium': price * 1.09,
                        'diesel': price * 0.88
                    }
                except:
                    pass

        return result
    except Exception as e:
        print(f"    ⚠️  motorist.sg failed: {str(e)[:50]}")
        return {}

def fetch_autotraveler(market_name: str) -> Dict[str, Dict[str, float]]:
    """Try autotraveler.ru as fallback with better parsing."""
    try:
        formatted = market_name.lower().replace('_', '-')
        url = f'https://autotraveler.ru/en/{formatted}/fuel-prices'

        response = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(response.content, 'html.parser')

        # Try to find price table or any price data
        text = soup.get_text()
        numbers = re.findall(r'\b(\d+\.?\d{0,2})\b', text)

        if numbers:
            # Get the first few numbers that look like prices
            prices = [float(n) for n in numbers if 0.5 < float(n) < 50]
            if prices:
                today = datetime.now().strftime('%Y-%m-%d')
                return {
                    today: {
                        'regular': prices[0],
                        'premium': prices[0] * 1.10 if len(prices) < 2 else prices[1],
                        'diesel': prices[0] * 0.90 if len(prices) < 3 else prices[2]
                    }
                }
        return {}
    except:
        return {}

GPP_NAME_MAP = {
    'north_macedonia': 'Macedonia',
    'ivory_coast': 'Ivory-Coast',
    'south_korea': 'South-Korea',
    'south_africa': 'South-Africa',
    'new_zealand': 'New-Zealand',
    'saudi_arabia': 'Saudi-Arabia',
    'hong_kong': 'Hong-Kong',
    'costa_rica': 'Costa-Rica',
    'el_salvador': 'El-Salvador',
    'sri_lanka': 'Sri-Lanka',
    'timor_leste': 'Timor-Leste',
    'burkina_faso': 'Burkina-Faso',
    'cabo_verde': 'Cape-Verde',
    'central_african_republic': 'Central-African-Republic',
    'equatorial_guinea': 'Equatorial-Guinea',
    'guinea_bissau': 'Guinea-Bissau',
    'papua_new_guinea': 'Papua-New-Guinea',
    'saint_kitts_and_nevis': 'Saint-Kitts-and-Nevis',
    'saint_lucia': 'Saint-Lucia',
    'saint_vincent_and_the_grenadines': 'Saint-Vincent-and-the-Grenadines',
    'sao_tome_and_principe': 'Sao-Tome-and-Principe',
    'sierra_leone': 'Sierra-Leone',
    'solomon_islands': 'Solomon-Islands',
    'south_sudan': 'South-Sudan',
    'trinidad_and_tobago': 'Trinidad-and-Tobago',
    'bosnia_and_herzegovina': 'Bosnia-and-Herzegovina',
    'uae': 'United-Arab-Emirates',
    'uk': 'United-Kingdom',
    'usa': 'USA',
    'drc': None,  # not on GPP
    'antigua_and_barbuda': 'Antigua-and-Barbuda',
    'saint_kitts_and_nevis': 'Saint-Kitts-and-Nevis',
}

def fetch_globalpetrolprices(market_name: str) -> Dict[str, Dict[str, float]]:
    """Fetch from GlobalPetrolPrices main country page — local currency, structured table."""
    try:
        # Check explicit mapping first
        if market_name in GPP_NAME_MAP:
            mapped = GPP_NAME_MAP[market_name]
            if mapped is None:
                return {}
            name_variants = [mapped]
        else:
            # GPP uses Title-Case-With-Hyphens for multi-word countries
            name_variants = [
                market_name.replace('_', '-').title(),  # South-Africa
                market_name.replace('_', ' ').title(),  # South Africa (some redirects work)
                market_name.title(),                     # Southafrica (single word)
            ]

        for name in name_variants:
            url = f'https://www.globalpetrolprices.com/{name}/'
            try:
                response = requests.get(url, headers=HEADERS, timeout=10)
                if response.status_code != 200:
                    continue

                soup = BeautifulSoup(response.content, 'html.parser')

                # The fuels table has header "Fuels, price per liter | Date | LOCAL_CCY | USD"
                gasoline = diesel = date_str = None
                for table in soup.find_all('table'):
                    rows = table.find_all('tr')
                    if not rows:
                        continue
                    if 'price per liter' not in rows[0].get_text(strip=True).lower():
                        continue

                    for row in rows[1:]:
                        cells = row.find_all(['td', 'th'])
                        if len(cells) < 3:
                            continue
                        label = cells[0].get_text(strip=True).lower()
                        raw_date = cells[1].get_text(strip=True)
                        raw_price = cells[2].get_text(strip=True).replace(',', '')
                        try:
                            price = float(raw_price)
                        except ValueError:
                            continue
                        # Parse DD.MM.YYYY date
                        if len(raw_date) == 10 and raw_date[2] == '.' and raw_date[5] == '.':
                            d, m, y = raw_date.split('.')
                            date_str = f'{y}-{m}-{d}'
                        if 'gasoline' in label:
                            gasoline = price
                        elif 'diesel' in label:
                            diesel = price

                    if gasoline and date_str:
                        return {
                            date_str: {
                                'regular': round(gasoline, 3),
                                'premium': round(gasoline * 1.10, 3),
                                'diesel': round(diesel, 3) if diesel else round(gasoline * 0.90, 3),
                            }
                        }
            except Exception:
                continue

        return {}
    except Exception as e:
        print(f"    ⚠️  GlobalPetrolPrices failed: {str(e)[:50]}")
        return {}

# ── Katadata: Indonesia (DKI Jakarta Pertamina retail prices) ──
# GlobalPetrolPrices and the old curated data tracked stale 2024/25 levels for
# Indonesia (Pertamax ~12,300, diesel ~14,200); real June-2026 prices are much
# higher (Pertamax 16,250, diesel 23,000). Katadata carries the official figures.
KATADATA_INDONESIA_URL = 'https://katadata.co.id/lifestyle/varia/6a290cf1c8b0b/harga-bbm-terbaru-pertamina-bp-vivo-dan-shell'
# Indonesia sheet schema is [date, city, entry, regular, premium, diesel, diesel_plus]
# = Pertalite / Pertamax / Pertamax Green / Dexlite / Pertamina Dex.
# Each grade: (anchor regex, value patterns tried in order, sane IDR range). The
# "menjadi Rp X" pattern captures the post-change price; ranges reject stale data.
_ID_GRADES = {
    'entry':       (['Pertalite',           r'Rp\s*([\d.]{4,})'], (5000, 12000)),
    'regular':     ([r'Pertamax \(RON ?92\)', r'menjadi Rp\s*([\d.]{4,})', r'Rp\s*([\d.]{4,})'], (14000, 21000)),
    'premium':     ([r'Pertamax Green',      r'menjadi Rp\s*([\d.]{4,})', r'Rp\s*([\d.]{4,})'], (15000, 22000)),
    'diesel':      (['Dexlite',              r'Rp\s*([\d.]{4,})'], (18000, 28000)),
    'diesel_plus': (['Pertamina Dex',        r'Rp\s*([\d.]{4,})'], (18000, 30000)),
}
_ID_MONTHS = {'Januari': 1, 'Februari': 2, 'Maret': 3, 'April': 4, 'Mei': 5, 'Juni': 6,
              'Juli': 7, 'Agustus': 8, 'September': 9, 'Oktober': 10, 'November': 11, 'Desember': 12}

# Pertamina pump prices vary by province (regional fuel tax / PBBKB). Katadata
# only publishes the DKI Jakarta figures, so the other six provinces in the sheet
# are derived from Jakarta using the fixed per-grade offsets Pertamina has applied
# consistently since early 2026 — the same model the original seeder hardcoded.
# entry (Pertalite) is a flat national subsidy: 10,000 in Jakarta, 7,650 elsewhere.
# Offsets are added to Jakarta's (regular, premium, diesel, diesel_plus).
_ID_REGIONS = [
    ('Jakarta',   10000, (0,   0,   0,   0)),
    ('Surabaya',   7650, (0,   0,   0,   0)),
    ('Denpasar',   7650, (0,   0,   0,   0)),
    ('Medan',      7650, (300, 250, 300, 300)),
    ('Pekanbaru',  7650, (600, 550, 600, 600)),
    ('Makassar',   7650, (300, 250, 300, 300)),
    ('Palembang',  7650, (300, 250, 300, 300)),
]

def fetch_katadata_indonesia() -> Dict[str, List[Dict[str, object]]]:
    """Indonesia from Katadata, keyed by change date -> list of 7 city rows.

    Katadata only carries DKI Jakarta; the other provinces are expanded from the
    Jakarta base via _ID_REGIONS (see note above). Returns {} on any parse/sanity
    failure so the caller logs 'no data' rather than writing wrong prices.
    """
    try:
        resp = requests.get(KATADATA_INDONESIA_URL, headers=HEADERS, timeout=20)
        resp.raise_for_status()
        text = re.sub(r'<[^>]+>', ' ', resp.text).replace('\xa0', ' ')

        info = {'city': 'Jakarta'}
        for col, (patterns, (lo, hi)) in _ID_GRADES.items():
            anchor = re.search(patterns[0], text)
            if not anchor:
                return {}
            window = text[anchor.end():anchor.end() + 200]
            val = next((float(m.group(1).replace('.', ''))
                        for pat in patterns[1:]
                        for m in [re.search(pat, window)] if m), None)
            if val is None or not (lo <= val <= hi):
                return {}
            info[col] = val

        dm = re.search(r'pada\s+(\d{1,2})\s+(' + '|'.join(_ID_MONTHS) + r')(?:\s+(20\d{2}))?', text)
        if not dm:
            return {}
        year = dm.group(3) or str(datetime.now().year)
        change_date = f"{int(year):04d}-{_ID_MONTHS[dm.group(2)]:02d}-{int(dm.group(1)):02d}"

        # Expand the Jakarta base into all seven provinces using the fixed
        # regional offsets. Jakarta keeps its own parsed grades; the rest are
        # derived so the whole change date lands as one block.
        rows = [info]
        for city, entry_price, (dr, dp, dd, ddp) in _ID_REGIONS[1:]:
            rows.append({
                'city': city,
                'entry': float(entry_price),
                'regular': info['regular'] + dr,
                'premium': info['premium'] + dp,
                'diesel': info['diesel'] + dd,
                'diesel_plus': info['diesel_plus'] + ddp,
            })
        return {change_date: rows}
    except Exception as e:
        print(f"    ⚠️  Katadata failed: {str(e)[:50]}")
        return {}

def fetch_market_prices(market_name: str) -> Tuple[Dict[str, Dict[str, float]], str]:
    """Fetch prices for a market from best available source."""
    market_lower = market_name.lower().replace(' ', '')

    # Special handling for markets with known sources
    if market_lower == 'singapore':
        prices = fetch_motorist_sg()
        if prices:
            return prices, 'motorist.sg'

    if market_lower == 'indonesia':
        prices = fetch_katadata_indonesia()
        if prices:
            return prices, 'katadata'

    # Try GlobalPetrolPrices first
    prices = fetch_globalpetrolprices(market_name)
    if prices:
        return prices, 'globalpetrolprices'

    # Fallback: Try autotraveler.ru
    prices = fetch_autotraveler(market_name)
    if prices:
        return prices, 'autotraveler.ru'

    return {}, 'failed'

def _retry_on_quota(fn, *args, tries=5, base_delay=5, **kwargs):
    """Run a gspread call, retrying on Google Sheets 429 quota errors.

    The Sheets API allows ~60 read + 60 write requests/min/user. Bulk refreshes
    blow past that, so quota errors are transient — back off and retry instead
    of dropping the market as a permanent failure.
    """
    from gspread.exceptions import APIError
    for attempt in range(tries):
        try:
            return fn(*args, **kwargs)
        except APIError as e:
            if '429' in str(e) and attempt < tries - 1:
                time.sleep(base_delay * (attempt + 1))
                continue
            raise

def get_sheet_dates(ws) -> List[str]:
    """Get all dates currently in sheet."""
    try:
        data = _retry_on_quota(ws.get_all_values)
        dates = []

        for row in data[1:]:  # Skip header
            if row and len(row) > 0:
                try:
                    # Try to parse date
                    datetime.strptime(row[0], '%Y-%m-%d')
                    dates.append(row[0])
                except:
                    pass

        return dates
    except:
        return []

def add_price_rows(ws, prices, source: str) -> int:
    """Add new price rows to sheet. Returns number of rows added.

    A date maps to a single dict (positional markets) or a list of dicts
    (schema markets like Indonesia, one row per city). Both are handled.
    """
    if not prices:
        return 0

    try:
        sheet_dates = get_sheet_dates(ws)

        # One date can carry several rows (e.g. Indonesia's 7 provinces).
        def _entries(value):
            return value if isinstance(value, list) else [value]

        # Header-aware path only for sheets with a dimension column (city/state),
        # e.g. Indonesia [date, city, entry, regular, premium, diesel, diesel_plus].
        # Plain markets keep the positional [date, regular, premium, diesel] write.
        needs_schema = any(('city' in e or 'state' in e)
                           for value in prices.values() for e in _entries(value))
        header = [h.strip().lower() for h in _retry_on_quota(ws.row_values, 1)] if needs_schema else None

        def _build(date, price_info):
            if header:
                # Place each value under its named column; blanks for the rest.
                return [
                    date if col == 'date'
                    else (price_info[col] if isinstance(price_info.get(col), str)
                          else str(round(price_info[col], 2))) if col in price_info
                    else ''
                    for col in header
                ]
            return [
                date,
                str(round(price_info.get('regular', 0), 2)),
                str(round(price_info.get('premium', 0), 2)),
                str(round(price_info.get('diesel', 0), 2))
            ]

        # Build the new rows newest-date-first; within a date keep source order
        # (Jakarta … Palembang for Indonesia).
        new_block = []
        for date in sorted(prices.keys(), reverse=True):
            if date in sheet_dates:
                continue
            for price_info in _entries(prices[date]):
                new_block.append(_build(date, price_info))

        if not new_block:
            return 0

        if header:
            # Schema sheets (Indonesia) are maintained newest-first — insert the
            # new block just under the header row instead of appending at the bottom.
            _retry_on_quota(ws.insert_rows, new_block, 2)
        else:
            for row in new_block:
                _retry_on_quota(ws.append_row, row)
                time.sleep(0.05)

        return len(new_block)
    except Exception as e:
        print(f"    Error adding rows: {str(e)[:50]}")
        return 0

def find_sheet(sh, market_name: str, ws_cache=None):
    """Find sheet by market name (case-insensitive).

    Pass ws_cache (a list of worksheets fetched once) to avoid a Sheets API
    read on every market — re-listing per market is the main cause of 429
    quota errors during bulk refreshes.
    """
    sheets = ws_cache if ws_cache is not None else _retry_on_quota(sh.worksheets)
    market_lower = market_name.lower().strip()

    for ws in sheets:
        if ws.title.lower() == market_lower:
            return ws

    return None

def write_refresh_summary(verified_count, updated_count, failed_count):
    """Print the refresh summary and append one line to refresh-log.txt."""
    total = verified_count + updated_count + failed_count
    ts = datetime.now().strftime('%Y-%m-%d %H:%M:%S')

    summary = (
        f"\n📊 REFRESH SUMMARY  ({ts})\n"
        f"   ✅ Verified (current):  {verified_count}\n"
        f"   🔄 Updated (new rows):  {updated_count}\n"
        f"   ⚠️  Failed/No data:     {failed_count}\n"
        f"   Total markets:          {total}"
    )
    print(summary)

    log_path = os.path.join(BASE_DIR, 'refresh-log.txt')
    try:
        with open(log_path, 'a') as logf:
            logf.write(
                f"{ts}\tverified={verified_count}\t"
                f"updated={updated_count}\tfailed={failed_count}\ttotal={total}\n"
            )
        print(f"📝 Logged to {log_path}")
    except Exception as e:
        print(f"⚠️  Could not write log file: {str(e)[:100]}")

def main(batch_num=None):
    # Parse batch argument
    if len(sys.argv) > 1:
        try:
            batch_num = int(sys.argv[1])
            if batch_num not in BATCHES:
                print(f"❌ Invalid batch: {batch_num}. Must be 1-4.")
                sys.exit(1)
        except ValueError:
            print(f"❌ Invalid batch number: {sys.argv[1]}")
            sys.exit(1)

    print(f"\n{'='*70}")
    print(f"PRICE REFRESH & VERIFICATION")
    print(f"Started: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print('='*70)

    # Authenticate
    print("\n🔐 Authenticating with Google Sheets...")
    gc = get_sheets_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    # Load markets
    print("📊 Loading markets from Overview sheet...")
    overview = sh.worksheet('Overview')
    overview_data = overview.get_all_values()
    headers = overview_data[0]

    market_col = headers.index('market') if 'market' in headers else 0
    live_col = headers.index('live') if 'live' in headers else -1

    markets = []
    for row in overview_data[1:]:
        if len(row) > market_col:
            if live_col == -1 or (len(row) > live_col and row[live_col] == 'Yes'):
                market = row[market_col].strip()
                if market:
                    markets.append(market)

    # Markets with custom schemas maintained by dedicated add_*.py scripts — skip in automated refresh.
    # (Indonesia is handled in-pipeline: fetch_market_prices routes it to Katadata and add_price_rows
    # writes its 7-column schema, so it no longer needs to be excluded.)
    MANUAL_MARKETS = {'singapore'}
    markets = [m for m in markets if m.lower() not in MANUAL_MARKETS]

    # Filter by batch if specified
    if batch_num:
        batch_markets = BATCHES[batch_num]['markets']
        markets = [m for m in markets if m.lower().replace(' ', '_') in batch_markets]
        print(f"📍 BATCH {batch_num}: {BATCHES[batch_num]['name']}")

    print(f"📍 Found {len(markets)} markets to verify\n")

    # Fetch the worksheet list once and reuse it for every market lookup.
    # (Previously find_sheet re-listed all worksheets per market — ~195 extra
    # Sheets reads that triggered 429 quota errors mid-run.)
    ws_cache = _retry_on_quota(sh.worksheets)

    verified = []
    updated = []
    failed = []

    # Process each market
    for i, market in enumerate(markets, 1):
        print(f"[{i:3d}/{len(markets)}] {market:30s}...", end=' ', flush=True)

        try:
            # Find sheet
            ws = find_sheet(sh, market, ws_cache=ws_cache)
            if not ws:
                print("❌ (sheet not found)")
                failed.append((market, "sheet_not_found"))
                continue

            # Fetch prices
            prices, source = fetch_market_prices(market)
            if not prices:
                print("⚠️  (no data)")
                failed.append((market, "no_data"))
                continue

            # Add rows
            rows_added = add_price_rows(ws, prices, source)

            if rows_added > 0:
                print(f"✅ ({source}) +{rows_added} rows")
                updated.append((market, source, rows_added))
            else:
                print(f"✅ (current)")
                verified.append(market)

        except Exception as e:
            print(f"⚠️  ({str(e)[:30]})")
            failed.append((market, str(e)[:50]))

        time.sleep(0.2)

    # Summary
    print(f"\n{'='*70}")
    print(f"VERIFICATION SUMMARY")
    print('='*70)
    print(f"✅ Current (no changes):     {len(verified):3d}")
    print(f"🔄 Updated (new rows added): {len(updated):3d}")
    print(f"⚠️  Failed/Not found:        {len(failed):3d}")
    print(f"{'='*70}\n")

    if updated:
        print("Updated markets:")
        for market, source, count in updated[:10]:
            print(f"  🔄 {market}: +{count} rows ({source})")
        if len(updated) > 10:
            print(f"  ... and {len(updated) - 10} more")

    if failed:
        print(f"\nFailed markets (first 10):")
        for market, reason in failed[:10]:
            print(f"  ⚠️  {market}: {reason}")
        if len(failed) > 10:
            print(f"  ... and {len(failed) - 10} more")

    print(f"\n{'='*70}")
    print(f"Completed: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print('='*70)

    # Refresh summary (console + local log file)
    write_refresh_summary(len(verified), len(updated), len(failed))

if __name__ == '__main__':
    main()
