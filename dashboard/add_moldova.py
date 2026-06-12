"""
add_moldova.py
Creates/overwrites the Moldova sheet in the Google Sheet.
Prices are national average pump prices in Moldovan Leu (MDL/litre).

Moldova fuel pricing:
  Moldova uses the Moldovan Leu (MDL). The National Bank of Moldova
  manages the currency with a managed float; MDL/USD has ranged
  approximately 16–20 MDL/USD in recent years.

  Moldova has no domestic oil production and imports all fuel via
  Romania (EU), Ukraine, and pipeline routes. Prices are market-driven.
  Moldova joined the Energy Community and has been harmonising its
  energy regulation with EU standards.

  Diesel is less expensive than gasoline in Moldova (typical for
  many post-Soviet markets, though the gap narrowed post-2022).

  Grades tracked:
    Benzin-95 (RON 95) — standard petrol → 'regular'
    Benzin-98 (RON 98) — premium; est. as regular + MDL 2 → 'premium'
    Motorina (Diesel)  → 'diesel' (confirmed cheaper than gasoline)

Key price events:
  2016-08-15: Gas all-time low MDL 15.16/L; diesel low MDL 12.85/L
  2022-06-13: Gas all-time high MDL 33.86/L (Ukraine war)
  2026-04-06: Diesel all-time high MDL 34.19/L (Hormuz crisis)
  2026-06-01: Gas MDL 30.03/L; diesel MDL 27.72/L (+50% YoY for both)

MDL/USD context:
  2016: ~19.7 MDL/USD  |  2020: ~17.2 MDL/USD  |  2022: ~18.4 MDL/USD
  2024: ~17.5 MDL/USD  |  2026: ~17.3 MDL/USD (30.03/1.74 = 17.26)

Currency: MDL (Moldovan Leu) per litre.

Sources:
  GlobalPetrolPrices.com/Moldova (weekly from Jun 2016)
  ANRE — National Regulatory Authority for Energy, Moldova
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

HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Jun 2026 — Hormuz crisis; diesel easing from Apr ATH ─────────────────
    ('2026-06-01', 1.73, 1.85, 1.6),  # ANCHOR — GPP confirmed; premium est.
    ('2026-05-01', 1.75, 1.87, 1.76),  # ANCHOR (1m ago GPP); gas & diesel confirmed; premium est.
    ('2026-04-06', 1.82, 1.94, 1.98),  # ANCHOR — diesel ATH (GPP); gas & premium est.
    ('2026-03-01', 1.59, 1.7, 1.55),  # ANCHOR (3m ago GPP diesel 24.30); gas est.
    ('2026-02-01', 1.44, 1.56, 1.36),  # est
    ('2026-01-01', 1.39, 1.5, 1.3),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 1.36, 1.47, 1.24),  # est
    ('2025-09-01', 1.33, 1.44, 1.21),  # est
    ('2025-06-02', 1.31, 1.43, 1.07),  # ANCHOR (1y ago GPP); gas & diesel confirmed; premium est.
    ('2025-03-01', 1.27, 1.39, 1.04),  # est
    ('2025-01-06', 1.27, 1.39, 1.03),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 1.33, 1.44, 1.07),  # est
    ('2024-01-08', 1.36, 1.47, 1.1),  # est
    ('2023-07-03', 1.44, 1.56, 1.18),  # est
    ('2023-01-02', 1.53, 1.65, 1.27),  # est — post-2022 elevated
    ('2022-06-13', 1.96, 2.07, 1.79),  # ANCHOR — gas ATH (GPP); diesel & premium est.
    ('2022-01-03', 1.42, 1.53, 1.16),  # est — pre-Ukraine
    ('2021-01-04', 1.16, 1.27, 0.92),  # est — COVID recovery
    ('2020-08-15', 0.9, 1.01, 0.75),  # ANCHOR — gas min ~15.16 (GPP); diesel min 12.85
    ('2020-01-06', 1.21, 1.33, 0.98),  # est — pre-COVID
    ('2019-01-07', 1.18, 1.3, 0.95),  # est
    ('2018-10-01', 1.3, 1.42, 1.07),  # est — 2018 oil spike
    ('2018-01-08', 1.1, 1.21, 0.9),  # est
    ('2017-01-09', 1.01, 1.13, 0.81),  # est
    ('2016-08-15', 0.88, 0.99, 0.74),  # ANCHOR — gas & diesel all-time lows (GPP)
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('moldova')
        print("Found existing Moldova sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Moldova sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='moldova', rows=60, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1)
                    print(f"  Rate limited — waiting {wait}s...")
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

    print(f'\n✅ Moldova sheet written — {len(ROWS)} rows + header.')
    print('Prices: MDL/litre. National average pump price.')
    print('NOTE: premium estimated as regular + MDL 2 throughout.')
    print('NOTE: Gas ATH MDL 33.86 (Jun 2022); diesel ATH MDL 34.19 (Apr 6 2026 — Hormuz).')
    print('NOTE: Gas & diesel all-time lows: MDL 15.16 / 12.85 (Aug 2016 — oil crash).')
    print('Sources: GlobalPetrolPrices.com/Moldova (weekly) | ANRE Moldova')

if __name__ == '__main__':
    main()
