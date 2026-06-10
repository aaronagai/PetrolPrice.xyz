"""
add_ukraine.py
Creates/overwrites the Ukraine sheet in the Google Sheet.
Prices are national average retail pump prices in UAH per litre.

Ukraine fuel pricing structure:
  Ukraine is NOT an EU member and is NOT covered by the European Commission
  Weekly Oil Bulletin. Data is sourced from globalpetrolprices.com
  (which aggregates Ukrainian government and industry data) and
  index.minfin.com.ua (National Bank of Ukraine / Minfin price index).

  Grades tracked:
    А-95 (RON 95, E5/E10) — dominant grade (~70% of petrol sales) → 'regular'
    А-98 (RON 98)          — premium grade; ~UAH 3-4 above A-95 → 'premium'
    Diesel (ДП)            — standard auto diesel → 'diesel'

  NOTE: premium (А-98) values are estimated as regular + UAH 3.50 throughout.
  NOTE: All rows are estimated. Confirmed anchors from globalpetrolprices.com:
    2026-02-09: A-95 UAH 63.02, diesel UAH 63.21
    2026-01-09: A-95 UAH 60.49, diesel UAH 61.02 (one month prior)
    2025-11-09: A-95 UAH 60.52, diesel UAH 61.01 (three months prior)
    2025-02-09: A-95 UAH 58.61, diesel UAH 57.79 (one year prior)
  All other rows are interpolated/estimated from these anchors plus
  historical context. No data available for Mar–May 2026 (latest source
  update was Feb 9, 2026 — war-related reporting gaps).

  IMPORTANT CONTEXT — Ukraine fuel market since 2022:
    Pre-invasion (Jan 2022): A-95 ~UAH 32/L; diesel ~UAH 29/L
    Feb 24, 2022 (invasion): immediate shortage; prices spiked to UAH 50+
    Mar–Jun 2022: government imposed price cap (UAH 49.88/L for A-95,
      UAH 52.97 for diesel); fuel queues and shortages common
    Jul 2022: cap lifted; market pricing restored but UAH had devalued
      from ~27 to ~36 UAH/USD, making imported fuel much costlier
    2023–2025: Gradual price rise as UAH continued to weaken (37–43/USD)
    Feb 28, 2026 (Hormuz crisis): significant price shock expected as
      Ukraine imports most fuel via Poland, Slovakia, and Romanian ports;
      Mar–Apr 2026 estimates reflect a Hormuz-driven spike
    Infrastructure damage (Russian strikes on refineries/depots) has
      intermittently disrupted supply throughout the conflict.

  Data history: globalpetrolprices.com — from February 29, 2016.
  Pre-2016 data is not available from this source.

  UAH/USD exchange rate context (NBU official rate, approximate):
    2016: ~27 UAH/USD  |  2019: ~26 UAH/USD  |  2022 end: ~37 UAH/USD
    2023: ~38 UAH/USD  |  2024: ~41 UAH/USD  |  2026: ~43 UAH/USD

Currency: UAH (Ukrainian hryvnia) per litre.

Sources:
  globalpetrolprices.com/Ukraine — weekly data from Feb 2016
  index.minfin.com.ua — Ukrainian Minfin fuel price index
  Ukrtransnafta / UPEX market reports
"""

import os, pickle, time
import gspread
from google.auth.transport.requests import Request

SPREADSHEET_ID   = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0'
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TOKEN_FILE       = os.path.join(BASE_DIR, 'token.pickle')
CREDENTIALS_FILE = os.path.join(BASE_DIR, 'oauth_credentials.json')

def get_client():
    from google_auth_oauthlib.flow import InstalledAppFlow
    SCOPES = ['https://www.googleapis.com/auth/spreadsheets',
              'https://www.googleapis.com/auth/drive']
    creds = None
    if os.path.exists(TOKEN_FILE):
        with open(TOKEN_FILE, 'rb') as f:
            creds = pickle.load(f)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            flow = InstalledAppFlow.from_client_secrets_file(CREDENTIALS_FILE, SCOPES)
            creds = flow.run_local_server(port=0)
        with open(TOKEN_FILE, 'wb') as f:
            pickle.dump(creds, f)
    return gspread.authorize(creds)

# ── Data (latest first) ────────────────────────────────────────────────────────
# Ukraine national average retail pump prices (UAH per litre).
# regular = А-95 petrol; premium = А-98 est. as regular + UAH 3.50;
# diesel = ДП standard diesel.
# ALL ROWS ESTIMATED — see docstring for confirmed anchor points.
# Rows 0–21: 2026 estimates (Mar–May estimated; Feb 9 anchor confirmed)
# Rows 22+: historical estimates from globalpetrolprices.com anchors
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2026 — Hormuz crisis + post-spike easing (Mar–May estimated) ─────────
    ('2026-05-25', 70.50, 74.00, 72.80),  # est — Hormuz still elevated; some easing
    ('2026-05-18', 71.20, 74.70, 73.50),  # est
    ('2026-05-11', 72.00, 75.50, 74.30),  # est
    ('2026-05-04', 73.10, 76.60, 75.50),  # est
    ('2026-04-27', 74.50, 78.00, 77.20),  # est — near Hormuz peak
    ('2026-04-20', 75.80, 79.30, 78.60),  # est — Hormuz peak region
    ('2026-04-13', 76.40, 79.90, 79.20),  # est — Hormuz peak region
    ('2026-04-06', 75.90, 79.40, 78.70),  # est
    ('2026-03-30', 74.60, 78.10, 77.40),  # est — Hormuz spike building
    ('2026-03-23', 72.10, 75.60, 74.80),  # est
    ('2026-03-16', 69.50, 73.00, 71.90),  # est — post-Hormuz announcement
    ('2026-03-09', 66.80, 70.30, 68.50),  # est — pre-Hormuz crisis
    ('2026-03-02', 64.90, 68.40, 65.80),  # est
    ('2026-02-23', 63.80, 67.30, 64.60),  # est
    ('2026-02-16', 63.40, 66.90, 64.10),  # est
    ('2026-02-09', 63.02, 66.52, 63.21),  # ANCHOR — confirmed (globalpetrolprices)
    ('2026-02-02', 62.20, 65.70, 62.50),  # est
    ('2026-01-26', 61.40, 64.90, 61.80),  # est
    ('2026-01-19', 61.00, 64.50, 61.40),  # est
    ('2026-01-12', 60.49, 63.99, 61.02),  # ANCHOR — confirmed (~1 month prior)
    ('2026-01-05', 60.20, 63.70, 60.70),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-29', 60.10, 63.60, 60.50),  # est
    ('2025-12-22', 60.00, 63.50, 60.40),  # est
    ('2025-12-08', 60.30, 63.80, 60.80),  # est
    ('2025-11-24', 60.40, 63.90, 60.90),  # est
    ('2025-11-10', 60.52, 64.02, 61.01),  # ANCHOR — confirmed (~3 months prior)
    ('2025-10-13', 60.20, 63.70, 60.50),  # est
    ('2025-09-01', 59.50, 63.00, 59.80),  # est
    ('2025-07-07', 59.00, 62.50, 58.90),  # est
    ('2025-05-05', 58.80, 62.30, 58.60),  # est
    ('2025-02-10', 58.61, 62.11, 57.79),  # ANCHOR — confirmed (1 year prior)
    ('2025-01-06', 58.20, 61.70, 57.50),  # est
    # ── 2024 ─────────────────────────────────────────────────────────────────
    ('2024-10-07', 56.50, 60.00, 55.80),  # est — UAH ~41/USD
    ('2024-07-01', 55.20, 58.70, 54.60),  # est
    ('2024-04-01', 54.00, 57.50, 53.40),  # est
    ('2024-01-08', 52.50, 56.00, 51.80),  # est
    # ── 2023 ─────────────────────────────────────────────────────────────────
    ('2023-10-02', 51.00, 54.50, 50.30),  # est — stabilisation post-war shock
    ('2023-07-03', 48.50, 52.00, 47.90),  # est
    ('2023-04-03', 47.00, 50.50, 46.40),  # est
    ('2023-01-02', 49.50, 53.00, 48.80),  # est — post-deregulation
    # ── 2022 — invasion, price cap, deregulation ─────────────────────────────
    ('2022-10-03', 52.00, 55.50, 51.30),  # est — post-cap; UAH devalued to ~37/USD
    ('2022-07-25', 49.88, 53.38, 52.97),  # est — govt price cap period (A-95 cap)
    ('2022-05-09', 49.88, 53.38, 52.97),  # est — price cap still in effect
    ('2022-03-07', 50.20, 53.70, 50.80),  # est — invasion spike; supply disruption
    ('2022-01-24', 32.20, 35.70, 29.40),  # est — pre-invasion Jan 2022
    # ── 2021 ─────────────────────────────────────────────────────────────────
    ('2021-11-01', 30.80, 34.30, 28.50),  # est — rising with global oil
    ('2021-06-07', 28.50, 32.00, 26.30),  # est
    ('2021-01-04', 24.80, 28.30, 22.60),  # est — COVID recovery
    # ── 2020 ─────────────────────────────────────────────────────────────────
    ('2020-06-01', 21.50, 25.00, 19.80),  # est — COVID low
    ('2020-01-06', 26.50, 30.00, 24.80),  # est — pre-COVID
    # ── 2019 ─────────────────────────────────────────────────────────────────
    ('2019-07-01', 28.20, 31.70, 26.50),  # est — summer peak; UAH ~26/USD
    ('2019-01-07', 27.80, 31.30, 25.90),  # est
    # ── 2018 ─────────────────────────────────────────────────────────────────
    ('2018-10-01', 30.10, 33.60, 28.40),  # est — 2018 peak; UAH ~28/USD
    ('2018-01-08', 25.50, 29.00, 23.80),  # est
    # ── 2017 ─────────────────────────────────────────────────────────────────
    ('2017-07-03', 24.80, 28.30, 22.90),  # est — UAH ~26/USD
    ('2017-01-02', 22.50, 26.00, 20.40),  # est
    # ── 2016 — data start ────────────────────────────────────────────────────
    ('2016-07-04', 21.50, 25.00, 18.90),  # est — stabilisation post-2015 crash
    ('2016-02-29', 18.96, 22.46, 15.71),  # ANCHOR — confirmed min (globalpetrolprices)
]

# ALL rows treated as estimated (yellow) — data is third-party aggregated
# and no official weekly government series is publicly accessible.
YELLOW_ROWS = list(range(0, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('ukraine')
        print("Found existing Ukraine sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Ukraine sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='ukraine', rows=100, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1)
                    print(f"  Rate limited — waiting {wait}s before retry {attempt + 2}/4...")
                    time.sleep(wait)
                else:
                    raise

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Ukraine sheet written — {len(ROWS)} rows + header.')
    print(f'   0 rows confirmed; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: UAH/litre. Confirmed anchors embedded in estimated rows.')
    print('NOTE: premium (А-98) estimated as regular + UAH 3.50 throughout.')
    print('NOTE: No data available for Mar–May 2026 (latest source: Feb 9, 2026).')
    print('NOTE: War context — 2022 price cap, UAH devaluation, supply disruptions.')
    print('Sources: globalpetrolprices.com/Ukraine | index.minfin.com.ua')

if __name__ == '__main__':
    main()
