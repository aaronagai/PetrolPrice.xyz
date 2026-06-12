#!/usr/bin/env python3
"""
pp-refresh.py - Daily price verification & refresh for all sheet markets.

For every "live: Yes" market in the Overview tab:
  1. Read the market's sheet (newest-first, header row 1) and find its latest
     price block (one row, or one row per state/city/zone/provider).
  2. Fetch the market's current price from its source (GlobalPetrolPrices in
     local currency; Katadata for Indonesia).
  3. If the source has a NEWER date: insert a new block at the top, scaling
     every fuel column of the latest block by the observed price ratio so
     regional spreads and grade gaps are preserved. Writes are header-aware —
     values land under named columns, never positionally.
  4. If the source date is already covered: compare values and report drift
     instead of silently calling it "current".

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
import random
from datetime import datetime, timedelta
from typing import Dict, List, Tuple, Optional
import gspread
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
import requests
from bs4 import BeautifulSoup

SPREADSHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0'

def _resolve_base_dir() -> str:
    """token.pickle lives one level up in the launchd deployment
    (~/Library/Application Support/PetrolPrice) and next to the script in some
    checkouts. Prefer the parent so refresh-log.txt keeps appending where the
    historical log lives; fall back to the script dir."""
    script_dir = os.path.dirname(os.path.abspath(__file__))
    parent = os.path.dirname(script_dir)
    for d in (parent, script_dir):
        if os.path.exists(os.path.join(d, 'token.pickle')):
            return d
    return parent

BASE_DIR = _resolve_base_dir()
TOKEN_FILE = os.path.join(BASE_DIR, 'token.pickle')
CREDENTIALS_FILE = os.path.join(BASE_DIR, 'oauth_credentials.json')
GPP_CACHE_FILE = os.path.join(BASE_DIR, 'gpp-cache.json')

# ── BATCH DEFINITIONS ──
BATCHES = {
    1: {'name': 'AD-HOC/VOLATILE', 'markets': ['singapore', 'thailand', 'south_korea']},
    2: {'name': 'WEEKLY OFFICIAL', 'markets': ['philippines', 'taiwan', 'hong_kong', 'usa', 'canada', 'brazil', 'australia', 'uk', 'germany', 'new_zealand']},
    3: {'name': 'BI-WEEKLY', 'markets': ['pakistan']},
    4: {'name': 'MONTHLY', 'markets': ['indonesia', 'china', 'russia', 'india', 'mexico', 'saudi_arabia', 'uae']},
}

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
}

# Markets handled outside this pipeline:
#   malaysia — served by the my-fuel API, has no sheet at all
MANUAL_MARKETS = {'malaysia'}

# Sheet column names that identify a per-region/per-provider dimension.
DIM_COLS = {'city', 'state', 'zone', 'province', 'provider', 'region', 'area', 'state_region'}
# Columns scaled by the diesel ratio instead of the gasoline ratio.
DIESEL_COLS = {'diesel', 'diesel_plus', 'kerosene'}
# Where the fetched gasoline price maps to, first present wins.
GAS_COLS = ['regular', 'entry']

# GPP publishes USD/litre for the USA; the usa sheet is USD/gallon.
UNIT_MULT = {'usa': 3.785411784}

# A scaled update outside these bounds is treated as an anomaly (likely a
# currency/unit mismatch or garbage in the sheet) and skipped with a flag.
RATIO_MIN, RATIO_MAX = 0.5, 2.0
# Source value within this fraction of the sheet's latest value counts as verified.
DRIFT_TOLERANCE = 0.05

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

# ════════════════════════════════════════════════════════════════════════════
# SOURCE: GlobalPetrolPrices (default for all markets, local currency)
# ════════════════════════════════════════════════════════════════════════════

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
    'czechia': 'Czech-Republic',
    'republic_of_congo': 'Congo',
    'antigua_and_barbuda': 'Antigua-and-Barbuda',
    # Not on GPP at all (404 or shell page, probed 2026-06-12) — fail fast
    # instead of burning 3 throttled requests per run on each.
    'drc': None,
    'myanmar': None,
    'macau': None,
    'vatican': None,
    'monaco': None,
    'san_marino': None,
    'marshall_islands': None,
    'micronesia': None,
    'kiribati': None,
    'palau': None,
    'nauru': None,
    'tuvalu': None,
}

class GppBlocked(Exception):
    pass

_GPP_SESSION = requests.Session()
_GPP_SESSION.headers.update(HEADERS)
_gpp_state = {'blocked': False, 'consecutive_empty': 0, 'backoff_used': False}

def _load_gpp_cache() -> dict:
    """Same-day response cache so a re-run (or a run resumed after a block)
    doesn't re-hit GPP for markets already fetched today."""
    try:
        with open(GPP_CACHE_FILE) as f:
            cache = json.load(f)
        if cache.get('_day') == datetime.now().strftime('%Y-%m-%d'):
            return cache
    except Exception:
        pass
    return {'_day': datetime.now().strftime('%Y-%m-%d')}

_gpp_cache = _load_gpp_cache()

def _save_gpp_cache():
    try:
        with open(GPP_CACHE_FILE, 'w') as f:
            json.dump(_gpp_cache, f)
    except Exception:
        pass

def _gpp_parse(html: str) -> Optional[Dict]:
    """Parse the 'Fuels, price per liter | Date | LOCAL | USD' table."""
    soup = BeautifulSoup(html, 'html.parser')
    gasoline = diesel = date_str = None
    for table in soup.find_all('table'):
        rows = table.find_all('tr')
        if not rows or 'price per liter' not in rows[0].get_text(strip=True).lower():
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
            if len(raw_date) == 10 and raw_date[2] == '.' and raw_date[5] == '.':
                d, m, y = raw_date.split('.')
                date_str = f'{y}-{m}-{d}'
            if 'gasoline' in label:
                gasoline = price
            elif 'diesel' in label:
                diesel = price
        if gasoline and date_str:
            return {'date': date_str, 'gasoline': gasoline, 'diesel': diesel}
    return None

def fetch_gpp(market_name: str) -> Optional[Dict]:
    """Fetch {date, gasoline, diesel} from GlobalPetrolPrices in local currency.

    Throttled (2-3.5s between requests) because GPP starts serving blocked or
    empty responses after a few dozen rapid hits — that is what turned whole
    runs into 165x 'no data'. On a detected block: back off 90s once, then give
    up on GPP for the rest of the run (GppBlocked) so the remaining markets
    report 'blocked' instead of being mistaken for missing data.
    """
    if _gpp_state['blocked']:
        raise GppBlocked()

    if market_name in _gpp_cache:
        return _gpp_cache[market_name]

    if market_name in GPP_NAME_MAP:
        mapped = GPP_NAME_MAP[market_name]
        if mapped is None:
            _gpp_cache[market_name] = None
            _save_gpp_cache()
            return None
        variants = [mapped]
    else:
        # GPP uses Title-Case-With-Hyphens for multi-word countries.
        variants = [
            market_name.replace('_', '-').title(),
            market_name.replace('_', ' ').title(),
            market_name.title(),
        ]

    not_found = 0
    shell_page = False
    for name in variants:
        url = f'https://www.globalpetrolprices.com/{name}/'
        time.sleep(random.uniform(2.0, 3.5))
        try:
            resp = _GPP_SESSION.get(url, timeout=15)
        except Exception:
            continue

        if resp.status_code in (403, 429):
            if not _gpp_state['backoff_used']:
                _gpp_state['backoff_used'] = True
                print("⏸ GPP block — 90s backoff...", end=' ', flush=True)
                time.sleep(90)
                try:
                    resp = _GPP_SESSION.get(url, timeout=15)
                except Exception:
                    continue
                if resp.status_code in (403, 429):
                    _gpp_state['blocked'] = True
                    raise GppBlocked()
            else:
                _gpp_state['blocked'] = True
                raise GppBlocked()

        if resp.status_code != 200:
            not_found += 1
            continue

        parsed = _gpp_parse(resp.text)
        if parsed:
            _gpp_state['consecutive_empty'] = 0
            _gpp_cache[market_name] = parsed
            _save_gpp_cache()
            return parsed

        # A full GPP page (nav, country heading) without a fuels table means
        # GPP has no current data for this market — a genuine miss, e.g. Brunei
        # or the Pacific micro-states.
        if len(resp.text) > 30000 and 'gasoline prices' in resp.text.lower():
            shell_page = True

    # 404s on every variant or a data-less shell page: the market genuinely
    # isn't covered — cache the miss for the day. Anything else that no longer
    # parses, across several markets in a row, means GPP is serving a
    # stub/captcha page (soft block) — stop hammering it.
    if not_found == len(variants) or shell_page:
        _gpp_cache[market_name] = None
        _save_gpp_cache()
        return None
    _gpp_state['consecutive_empty'] += 1
    if _gpp_state['consecutive_empty'] >= 8:
        _gpp_state['blocked'] = True
        raise GppBlocked()
    return None

# ════════════════════════════════════════════════════════════════════════════
# DEDICATED NATIONAL SOURCES (preferred over GPP; GPP stays the fallback)
# ════════════════════════════════════════════════════════════════════════════

# ── EU Weekly Oil Bulletin ──
# Official weekly pump prices ("prices with taxes": Euro-super 95 + automotive
# gas oil, EUR per 1000 l, one row per member state). The download UUID is the
# bulletin page's standing link, refreshed in place every week; the page is
# scraped first in case the link ever moves. Euro-area markets only — the
# bulletin reports EUR, and our non-euro sheets (czechia, poland, denmark,
# hungary, romania, sweden, bulgaria) are kept in national currency, so those
# stay on GPP.
EU_BULLETIN_PAGE = 'https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en'
EU_BULLETIN_FALLBACK_URL = 'https://energy.ec.europa.eu/document/download/264c2d0f-f161-4ea3-a777-78faae59bea0_en'
EU_BULLETIN_MARKETS = {
    'austria', 'belgium', 'bulgaria', 'croatia', 'cyprus', 'estonia', 'finland',
    'france', 'germany', 'greece', 'ireland', 'italy', 'latvia', 'lithuania',
    'luxembourg', 'malta', 'netherlands', 'portugal', 'slovakia', 'slovenia', 'spain',
}
# Non-euro members: bulletin EUR values are converted to the sheet's national
# currency with the ECB daily reference rate. (Bulgaria is euro since 2026 —
# its sheet is EUR, so it lives in EU_BULLETIN_MARKETS above.)
EU_BULLETIN_NONEURO = {
    'czechia': 'CZK', 'denmark': 'DKK', 'hungary': 'HUF',
    'poland': 'PLN', 'romania': 'RON', 'sweden': 'SEK',
}

ECB_FX_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'
_ecb_memo = {'loaded': False, 'rates': {}}

def fetch_ecb_rates() -> Dict[str, float]:
    """ECB daily reference rates, EUR -> currency. BGN is pegged and no longer
    quoted after Bulgaria's euro accession path; keep the fixed peg as backup."""
    if _ecb_memo['loaded']:
        return _ecb_memo['rates']
    _ecb_memo['loaded'] = True
    try:
        resp = requests.get(ECB_FX_URL, headers=HEADERS, timeout=20)
        rates = {c: float(r) for c, r in
                 re.findall(r"currency='([A-Z]{3})'\s+rate='([\d.]+)'", resp.text)}
        if rates:
            rates.setdefault('BGN', 1.95583)
            _ecb_memo['rates'] = rates
    except Exception:
        pass
    return _ecb_memo['rates']

_eu_bulletin_memo = {'loaded': False, 'data': {}}

def fetch_eu_oil_bulletin() -> Dict[str, Dict]:
    """One download serves every EU market in the run. Returns
    {market_lower: {'date', 'gasoline', 'diesel'}} (EUR per litre).
    openpyxl is optional — missing or any failure means {} -> GPP fallback."""
    if _eu_bulletin_memo['loaded']:
        return _eu_bulletin_memo['data']
    _eu_bulletin_memo['loaded'] = True
    try:
        import openpyxl
        from io import BytesIO

        urls = []
        try:
            page = requests.get(EU_BULLETIN_PAGE, headers=HEADERS, timeout=20)
            for m in re.finditer(r'href="(/document/download/[^"]+)"', page.text):
                if 'with%20taxes' in m.group(1).lower():
                    urls.append('https://energy.ec.europa.eu' + m.group(1))
        except Exception:
            pass
        urls.append(EU_BULLETIN_FALLBACK_URL)

        for url in urls:
            try:
                resp = requests.get(url, headers=HEADERS, timeout=30)
                resp.raise_for_status()
                ws = openpyxl.load_workbook(BytesIO(resp.content), read_only=True).worksheets[0]
                rows = list(ws.iter_rows(values_only=True))
                date = next((r[0].strftime('%Y-%m-%d') for r in rows[:3]
                             if r and isinstance(r[0], datetime)), None)
                if not date:
                    continue
                data = {}
                for r in rows:
                    name = str(r[0] or '').strip().lower()
                    if name in EU_BULLETIN_MARKETS or name in EU_BULLETIN_NONEURO:
                        try:
                            gas, diesel = float(r[1]) / 1000.0, float(r[2]) / 1000.0
                        except (TypeError, ValueError):
                            continue
                        data[name] = {'date': date, 'gasoline': round(gas, 3), 'diesel': round(diesel, 3)}
                if data:
                    _eu_bulletin_memo['data'] = data
                    break
            except Exception:
                continue
    except Exception:
        pass
    return _eu_bulletin_memo['data']

def fetch_uk_gov() -> Optional[Dict]:
    """UK weekly road fuel prices (gov.uk statistics): the stats page links a
    dated CSV with ULSP/ULSD pump prices in pence per litre -> GBP per litre."""
    try:
        page = requests.get('https://www.gov.uk/government/statistics/weekly-road-fuel-prices',
                            headers=HEADERS, timeout=20)
        m = re.search(r'href="(https://assets\.publishing\.service\.gov\.uk/[^"]+\.csv)"', page.text)
        if not m:
            return None
        csv_text = requests.get(m.group(1), headers=HEADERS, timeout=20).text
        best = None
        for line in csv_text.strip().splitlines()[1:]:
            parts = line.split(',')
            if len(parts) < 3:
                continue
            try:
                d = datetime.strptime(parts[0].strip(), '%d/%m/%Y')
                ulsp, ulsd = float(parts[1]), float(parts[2])
            except ValueError:
                continue
            if best is None or d > best[0]:
                best = (d, ulsp, ulsd)
        if not best:
            return None
        d, ulsp, ulsd = best
        return {'date': d.strftime('%Y-%m-%d'),
                'gasoline': round(ulsp / 100.0, 4), 'diesel': round(ulsd / 100.0, 4)}
    except Exception:
        return None

def fetch_usa_aaa() -> Optional[Dict]:
    """AAA national average pump prices, USD per US gallon — the usa sheet's
    native unit (GPP publishes USD/litre instead). AAA moves a little every
    day, so updates carry min_change: the run only writes a new 51-state block
    when the average has actually moved, not for daily penny noise."""
    try:
        resp = requests.get('https://gasprices.aaa.com/', headers=HEADERS, timeout=20)
        soup = BeautifulSoup(resp.text, 'html.parser')
        for table in soup.find_all('table'):
            rows = table.find_all('tr')
            if not rows:
                continue
            head = [c.get_text(strip=True).lower() for c in rows[0].find_all(['td', 'th'])]
            if 'regular' not in head or 'diesel' not in head:
                continue
            ri, di = head.index('regular'), head.index('diesel')
            for r in rows[1:]:
                cells = [c.get_text(strip=True) for c in r.find_all(['td', 'th'])]
                if cells and 'current' in cells[0].lower() and len(cells) > max(ri, di):
                    gas = _to_float(cells[ri].replace('$', ''))
                    diesel = _to_float(cells[di].replace('$', ''))
                    if gas and 1.0 < gas < 10.0:
                        return {'date': datetime.now().strftime('%Y-%m-%d'),
                                'gasoline': gas, 'diesel': diesel, 'min_change': 0.01}
        return None
    except Exception:
        return None

def fetch_eu_bulletin_market(market_lower: str) -> Optional[Dict]:
    """Bulletin value for one market; non-euro members are converted from EUR
    to the sheet's national currency at the ECB daily reference rate."""
    src = fetch_eu_oil_bulletin().get(market_lower)
    if not src:
        return None
    ccy = EU_BULLETIN_NONEURO.get(market_lower)
    if ccy:
        rate = fetch_ecb_rates().get(ccy)
        if not rate:
            return None
        src = {'date': src['date'],
               'gasoline': round(src['gasoline'] * rate, 3),
               'diesel': round(src['diesel'] * rate, 3)}
    return src

def fetch_canada_caa() -> Optional[Dict]:
    """CAA national average (regular grade), cents/litre -> CAD/litre. CAA
    publishes no national diesel figure, so diesel rides the gasoline ratio.
    'Yesterday (Avg.)' is the freshest closed figure -> dated yesterday, with
    the same min_change gate as AAA so daily noise doesn't write 13-province
    blocks every run."""
    try:
        resp = requests.get('https://www.caa.ca/gas-prices/', headers=HEADERS, timeout=20)
        soup = BeautifulSoup(resp.text, 'html.parser')
        for table in soup.find_all('table'):
            for r in table.find_all('tr'):
                cells = [c.get_text(strip=True) for c in r.find_all(['td', 'th'])]
                if len(cells) >= 2 and cells[0].lower().startswith('yesterday'):
                    m = re.match(r'([\d.]+)\s*/\s*l', cells[1].lower())
                    if not m:
                        continue
                    cents = float(m.group(1))
                    if not (80 <= cents <= 400):
                        return None
                    return {'date': (datetime.now() - timedelta(days=1)).strftime('%Y-%m-%d'),
                            'gasoline': round(cents / 100.0, 3), 'diesel': None,
                            'min_change': 0.01}
        return None
    except Exception:
        return None

def dedicated_source_for(market_lower: str):
    """(source_label, fetch_callable) for markets with a better-than-GPP
    national source; None means the market uses GPP directly."""
    if market_lower in EU_BULLETIN_MARKETS or market_lower in EU_BULLETIN_NONEURO:
        return ('eu-oil-bulletin', lambda: fetch_eu_bulletin_market(market_lower))
    if market_lower == 'uk':
        return ('gov.uk', fetch_uk_gov)
    if market_lower == 'usa':
        return ('aaa', fetch_usa_aaa)
    if market_lower == 'canada':
        return ('caa', fetch_canada_caa)
    return None

# ════════════════════════════════════════════════════════════════════════════
# SOURCE: motorist.sg (Singapore — per-provider pump prices)
# ════════════════════════════════════════════════════════════════════════════
# The price table is grades-as-rows x brands-as-columns; brands are identified
# by their logo filename (essologo-*.svg etc.). Sheet schema is
# [date, provider, entry, regular, premium, diesel] = 92 / 95 / 98 / diesel;
# the table's "Premium" tier row (V-Power etc.) has no sheet column — skipped.
_SG_PROVIDERS = {'esso': 'Esso', 'shell': 'Shell', 'spc': 'SPC', 'caltex': 'Caltex', 'sinopec': 'Sinopec'}
_SG_GRADE_COLS = {'92': 'entry', '95': 'regular', '98': 'premium', 'diesel': 'diesel'}

def fetch_motorist_singapore() -> Dict[str, List[Dict[str, object]]]:
    """Singapore from motorist.sg, keyed by change date -> one row per provider.

    The current-price table carries the values; the price-history chart carries
    the date of the latest change. Returns {} on any parse failure so the
    caller logs 'no data' rather than writing wrong prices.
    """
    try:
        resp = requests.get('https://www.motorist.sg/petrol-prices', headers=HEADERS, timeout=20)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, 'html.parser')

        table = next((t for t in soup.find_all('table')
                      if any('logo' in (img.get('src') or '') for img in t.find_all('img'))), None)
        if table is None:
            return {}
        rows = table.find_all('tr')

        # Brand column order from the logo filenames in the header row.
        brands = []
        for r in rows:
            imgs = r.find_all('img')
            if len(imgs) >= 3:
                for img in imgs:
                    m = re.search(r'(esso|shell|spc|caltex|sinopec)logo', img.get('src') or '', re.I)
                    brands.append(_SG_PROVIDERS[m.group(1).lower()] if m else None)
                break
        if sum(1 for b in brands if b) < 3:
            return {}

        providers = {b: {'provider': b} for b in brands if b}
        for r in rows:
            cells = [c.get_text(strip=True) for c in r.find_all(['td', 'th'])]
            if not cells:
                continue
            col = _SG_GRADE_COLS.get(cells[0].lower())
            if not col:
                continue
            for b, v in zip(brands, cells[1:1 + len(brands)]):
                if b is None:
                    continue
                v = v.replace('$', '').strip()
                if v != '-':
                    price = _to_float(v)
                    if price is None or not (1.0 <= price <= 10.0):
                        return {}
                providers[b][col] = v   # keep '-' for grades a brand doesn't sell
        plist = [p for p in providers.values() if 'regular' in p and 'diesel' in p]
        if len(plist) < 3:
            return {}

        # Change date = newest point across the price-history chart series.
        date_str = None
        m = re.search(r'Chartkick\["LineChart"\]\("chart-1",\s*(\[.*?\])\s*,\s*\{', resp.text, re.DOTALL)
        if m:
            try:
                latest = None
                for series in json.loads(m.group(1)):
                    for d, _v in series.get('data', []):
                        dt = datetime.strptime(d, '%d %b %y')
                        if latest is None or dt > latest:
                            latest = dt
                if latest:
                    date_str = latest.strftime('%Y-%m-%d')
            except Exception:
                pass
        if not date_str:
            date_str = datetime.now().strftime('%Y-%m-%d')
        return {date_str: plist}
    except Exception as e:
        print(f"    ⚠️  motorist.sg failed: {str(e)[:50]}")
        return {}

# ════════════════════════════════════════════════════════════════════════════
# SOURCE: Katadata (Indonesia — DKI Jakarta Pertamina retail prices)
# ════════════════════════════════════════════════════════════════════════════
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

# ════════════════════════════════════════════════════════════════════════════
# SHEET MODEL
# ════════════════════════════════════════════════════════════════════════════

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

def _parse_date(s: str) -> Optional[datetime]:
    try:
        return datetime.strptime(str(s).strip(), '%Y-%m-%d')
    except Exception:
        return None

def _to_float(s) -> Optional[float]:
    try:
        return float(str(s).replace(',', '').strip())
    except Exception:
        return None

def _fmt_like(value: float, like: str) -> str:
    """Format value with the same number of decimals as the old cell."""
    m = re.search(r'\.(\d+)$', str(like).strip())
    decimals = len(m.group(1)) if m else 2
    return f'{value:.{decimals}f}'

class SheetModel:
    """Parsed view of one market tab: named header, optional region/provider
    dimension column, all dated rows, and the latest date's block of rows."""

    def __init__(self, vals: List[List[str]]):
        self.header = [h.strip().lower() for h in (vals[0] if vals else [])]
        self.width = max((i for i, h in enumerate(self.header) if h), default=0) + 1
        self.dim_idx = next((i for i, h in enumerate(self.header) if h in DIM_COLS), None)
        self.date_idx = self.header.index('date') if 'date' in self.header else 0
        self.gas_idx = next((self.header.index(c) for c in GAS_COLS if c in self.header), None)
        self.diesel_idx = self.header.index('diesel') if 'diesel' in self.header else None
        self.rows = vals[1:]

        self.dates = set()
        self.latest_date = None
        for row in self.rows:
            d = _parse_date(row[self.date_idx]) if len(row) > self.date_idx else None
            if d:
                self.dates.add(d.strftime('%Y-%m-%d'))
                if self.latest_date is None or d > self.latest_date:
                    self.latest_date = d

        # Latest block: consecutive rows carrying the latest date (a blank date
        # continues the block — provider sheets only date the first row).
        self.latest_block = []
        if self.latest_date:
            latest_str = self.latest_date.strftime('%Y-%m-%d')
            in_block = False
            for row in self.rows:
                cell = row[self.date_idx].strip() if len(row) > self.date_idx else ''
                if cell == latest_str:
                    in_block = True
                    self.latest_block.append(row)
                elif in_block and cell == '':
                    self.latest_block.append(row)
                elif in_block:
                    break

    def _block_mean(self, idx: Optional[int]) -> Optional[float]:
        if idx is None:
            return None
        nums = [_to_float(r[idx]) for r in self.latest_block if len(r) > idx]
        nums = [n for n in nums if n]
        return sum(nums) / len(nums) if nums else None

    def latest_gas(self) -> Optional[float]:
        return self._block_mean(self.gas_idx)

    def latest_diesel(self) -> Optional[float]:
        return self._block_mean(self.diesel_idx)

    def build_scaled_block(self, new_date: str, gas: float, diesel: Optional[float]) -> Tuple[Optional[List[List[str]]], str]:
        """New block for new_date: every fuel column of the latest block scaled
        by the per-grade ratio (gasoline ratio for petrol grades, diesel ratio
        for diesel grades). Keeps regional spreads and grade gaps intact while
        anchoring the level to the freshly observed national price.
        """
        old_gas = self.latest_gas()
        if not old_gas:
            return None, 'no usable gasoline value in latest block'
        gas_ratio = gas / old_gas

        old_diesel = self.latest_diesel()
        diesel_ratio = (diesel / old_diesel) if (diesel and old_diesel) else gas_ratio

        for label, ratio in (('gasoline', gas_ratio), ('diesel', diesel_ratio)):
            if not (RATIO_MIN <= ratio <= RATIO_MAX):
                return None, f'{label} ratio {ratio:.2f} outside sanity bounds'

        block = []
        for row in self.latest_block:
            new_row = []
            for i in range(self.width):
                h = self.header[i] if i < len(self.header) else ''
                old = row[i] if i < len(row) else ''
                if i == self.date_idx:
                    new_row.append(new_date)
                elif i == self.dim_idx:
                    new_row.append(old)
                elif h:
                    n = _to_float(old)
                    if n is None:
                        new_row.append(old)
                    else:
                        ratio = diesel_ratio if h in DIESEL_COLS else gas_ratio
                        new_row.append(_fmt_like(n * ratio, old))
                else:
                    new_row.append('')
            block.append(new_row)
        return (block, '') if block else (None, 'empty latest block')

def write_named_rows(ws, model: SheetModel, prices: Dict) -> int:
    """Writer for sources that provide absolute per-row values (Indonesia's
    Katadata cities, Singapore's motorist.sg providers): each dict is placed
    under named columns, newest block inserted just below the header."""
    new_block = []
    for date in sorted(prices.keys(), reverse=True):
        if date in model.dates:
            continue
        for info in prices[date]:
            row = []
            for i in range(model.width):
                h = model.header[i] if i < len(model.header) else ''
                if h == 'date':
                    row.append(date)
                elif h in info:
                    v = info[h]
                    row.append(v if isinstance(v, str) else str(round(v, 2)))
                else:
                    row.append('')
            new_block.append(row)
    if new_block:
        # USER_ENTERED so dates/prices become real date/number cells; the RAW
        # default stores text (leading-apostrophe cells the site can't chart).
        _retry_on_quota(ws.insert_rows, new_block, 2, value_input_option='USER_ENTERED')
    return len(new_block)

# ════════════════════════════════════════════════════════════════════════════
# MAIN
# ════════════════════════════════════════════════════════════════════════════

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

def write_refresh_summary(counts: Dict[str, int]):
    """Print the refresh summary and append one line to refresh-log.txt."""
    ts = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    total = sum(counts.values())

    summary = (
        f"\n📊 REFRESH SUMMARY  ({ts})\n"
        f"   ✅ Verified (source matches sheet):  {counts['verified']}\n"
        f"   🔄 Updated (new block inserted):     {counts['updated']}\n"
        f"   📐 Drift (same date, values differ): {counts['drift']}\n"
        f"   🚧 Anomaly (update skipped):         {counts['anomaly']}\n"
        f"   ⛔ Source blocked:                   {counts['blocked']}\n"
        f"   ⚠️  Failed/No data:                  {counts['failed']}\n"
        f"   Total markets:                       {total}"
    )
    print(summary)

    log_path = os.path.join(BASE_DIR, 'refresh-log.txt')
    try:
        with open(log_path, 'a') as logf:
            logf.write(
                f"{ts}\tverified={counts['verified']}\tupdated={counts['updated']}\t"
                f"drift={counts['drift']}\tanomaly={counts['anomaly']}\t"
                f"blocked={counts['blocked']}\tfailed={counts['failed']}\ttotal={total}\n"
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

    today = datetime.now()
    results = {k: [] for k in ('verified', 'updated', 'drift', 'anomaly', 'blocked', 'failed')}
    stale = []  # (market, days_behind, latest_date) for sheets >14 days old

    for i, market in enumerate(markets, 1):
        print(f"[{i:3d}/{len(markets)}] {market:30s}...", end=' ', flush=True)
        market_lower = market.lower().replace(' ', '_')

        try:
            ws = find_sheet(sh, market, ws_cache=ws_cache)
            if not ws:
                print("❌ (sheet not found)")
                results['failed'].append((market, 'sheet_not_found'))
                continue

            vals = _retry_on_quota(ws.get_all_values)
            model = SheetModel(vals)
            if not model.latest_date:
                print("❌ (no dated rows in sheet)")
                results['failed'].append((market, 'no_dated_rows'))
                continue

            # ── Markets with their own absolute-value source & named writer ──
            named_source = {'indonesia': ('katadata', fetch_katadata_indonesia),
                            'singapore': ('motorist.sg', fetch_motorist_singapore)}.get(market_lower)
            if named_source:
                source_name, fetcher = named_source
                prices = fetcher()
                if not prices:
                    print("⚠️  (no data)")
                    results['failed'].append((market, 'no_data'))
                else:
                    added = write_named_rows(ws, model, prices)
                    if added:
                        print(f"🔄 ({source_name}) +{added} rows")
                        results['updated'].append((market, source_name, added))
                    else:
                        print("✅ (current)")
                        results['verified'].append(market)
                continue

            # ── Everything else: dedicated national source, GPP fallback ──
            src = None
            source_label = 'globalpetrolprices'
            dedicated = dedicated_source_for(market_lower)
            if dedicated:
                label, fetcher = dedicated
                try:
                    src = fetcher()
                except Exception:
                    src = None
                if src:
                    source_label = label
            if not src:
                try:
                    src = fetch_gpp(market_lower)
                except GppBlocked:
                    print("⛔ (GPP blocked)")
                    results['blocked'].append(market)
                    continue

            if not src:
                print("⚠️  (no data)")
                results['failed'].append((market, 'no_data'))
                continue

            # Dedicated sources return sheet-native units; only GPP needs the
            # per-market unit conversion (USD/litre -> usa's USD/gallon).
            mult = UNIT_MULT.get(market_lower, 1.0) if source_label == 'globalpetrolprices' else 1.0
            gas = src['gasoline'] * mult
            diesel = src['diesel'] * mult if src.get('diesel') else None
            src_date = _parse_date(src['date'])
            if not src_date or src_date > today + timedelta(days=1):
                print(f"⚠️  (bad source date {src['date']})")
                results['failed'].append((market, f"bad_date:{src['date']}"))
                continue

            # Daily-average sources (AAA) move a little every day; only write
            # when the price has actually changed beyond the source's noise band.
            update_needed = src_date > model.latest_date
            if update_needed and src.get('min_change'):
                old_gas = model.latest_gas()
                if old_gas and abs(gas / old_gas - 1.0) < src['min_change']:
                    update_needed = False

            if update_needed:
                block, err = model.build_scaled_block(src['date'], gas, diesel)
                if block is None:
                    print(f"🚧 (anomaly: {err})")
                    results['anomaly'].append((market, err))
                else:
                    # USER_ENTERED: see write_named_rows — RAW stores text.
                    _retry_on_quota(ws.insert_rows, block, 2, value_input_option='USER_ENTERED')
                    print(f"🔄 ({source_label} {src['date']}) +{len(block)} rows")
                    results['updated'].append((market, source_label, len(block)))
                    model.latest_date = src_date
            else:
                # Source date already covered — verify the values instead of
                # assuming "date present" means "prices correct".
                sheet_gas = model.latest_gas()
                if sheet_gas and gas:
                    diff = abs(gas - sheet_gas) / sheet_gas
                    if diff <= DRIFT_TOLERANCE:
                        print(f"✅ (verified, Δ{diff*100:.1f}%)")
                        results['verified'].append(market)
                    else:
                        print(f"📐 (drift {diff*100:.0f}%: sheet {sheet_gas:.2f} vs {source_label} {gas:.2f})")
                        results['drift'].append((market, sheet_gas, gas, src['date']))
                else:
                    print("✅ (current)")
                    results['verified'].append(market)

            days_behind = (today - model.latest_date).days
            if days_behind > 14:
                stale.append((market, days_behind, model.latest_date.strftime('%Y-%m-%d')))

        except Exception as e:
            print(f"⚠️  ({str(e)[:40]})")
            results['failed'].append((market, str(e)[:50]))

    # Summary
    print(f"\n{'='*70}")
    print(f"VERIFICATION SUMMARY")
    print('='*70)
    print(f"✅ Verified (source matches):  {len(results['verified']):3d}")
    print(f"🔄 Updated (new block):        {len(results['updated']):3d}")
    print(f"📐 Drift (needs review):       {len(results['drift']):3d}")
    print(f"🚧 Anomaly (skipped write):    {len(results['anomaly']):3d}")
    print(f"⛔ Blocked at source:          {len(results['blocked']):3d}")
    print(f"⚠️  Failed/No data:            {len(results['failed']):3d}")
    print('='*70)

    if results['updated']:
        print("\nUpdated markets:")
        for market, source, count in results['updated'][:15]:
            print(f"  🔄 {market}: +{count} rows ({source})")
        if len(results['updated']) > 15:
            print(f"  ... and {len(results['updated']) - 15} more")

    if results['drift']:
        print("\nDrift (sheet vs source disagree for the same date — review):")
        for market, sheet_v, src_v, d in results['drift'][:15]:
            print(f"  📐 {market}: sheet {sheet_v:.2f} vs source {src_v:.2f} ({d})")

    if results['anomaly']:
        print("\nAnomalies (update skipped, needs a human):")
        for market, err in results['anomaly'][:15]:
            print(f"  🚧 {market}: {err}")

    if results['failed']:
        print(f"\nFailed markets (first 10):")
        for market, reason in results['failed'][:10]:
            print(f"  ⚠️  {market}: {reason}")
        if len(results['failed']) > 10:
            print(f"  ... and {len(results['failed']) - 10} more")

    if stale:
        stale.sort(key=lambda x: -x[1])
        print(f"\n⏳ Stale sheets (>14 days behind today): {len(stale)}")
        for market, days, d in stale[:15]:
            print(f"  ⏳ {market}: {days}d (latest {d})")

    print(f"\n{'='*70}")
    print(f"Completed: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print('='*70)

    write_refresh_summary({
        'verified': len(results['verified']),
        'updated': len(results['updated']),
        'drift': len(results['drift']),
        'anomaly': len(results['anomaly']),
        'blocked': len(results['blocked']),
        'failed': len(results['failed']),
    })

if __name__ == '__main__':
    main()
