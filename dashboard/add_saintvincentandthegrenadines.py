"""
add_saintvincentandthegrenadines.py
Creates/overwrites the Saint Vincent and the Grenadines sheet.
Prices are government-regulated pump prices in East Caribbean Dollar (XCD/litre).

Saint Vincent and the Grenadines fuel pricing:
  SVG uses the East Caribbean Dollar (XCD), permanently pegged at
  2.70 XCD per USD. Fuel prices are government-regulated and change
  infrequently. GlobalPetrolPrices.com does not have current price data
  for SVG (reported as 0.000 for Jun 2026); estimates are based on
  regional XCD island patterns and available historical context.

  Grades tracked:
    Unleaded 95 (regular petrol) → 'regular'
    Premium (est. regular + XCD 0.15) → 'premium'
    Diesel → 'diesel' (estimated)

  NOTE: All rows estimated. GPP does not currently report a valid price
    for SVG. Prices inferred from XCD regional patterns (comparable to
    Saint Lucia, Grenada). World XCD average is ~4.14 XCD/L (Jun 2026).

Currency: XCD (East Caribbean Dollar) per litre; 2.70 XCD = 1 USD (fixed).

Sources:
  GlobalPetrolPrices.com/Saint-Vincent-and-the-Grenadines (limited data)
  Government of Saint Vincent and the Grenadines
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
# SVG government-regulated pump prices (XCD/litre). All values estimated
# from XCD regional patterns (Saint Lucia, Grenada comparable islands).
# GPP reports no current price for SVG as of Jun 2026.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2026 — estimated from regional XCD pattern ────────────────────────────
    ('2026-06-01', 3.65, 3.80, 3.65),  # est — GPP shows no data; regional estimate
    ('2026-01-01', 3.50, 3.65, 3.50),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-06-01', 3.40, 3.55, 3.40),  # est
    ('2025-01-01', 3.35, 3.50, 3.35),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-01-08', 3.30, 3.45, 3.25),  # est
    ('2023-01-02', 3.50, 3.65, 3.45),  # est
    ('2022-07-04', 3.90, 4.05, 3.85),  # est — Ukraine war peak (XCD islands)
    ('2022-01-03', 3.20, 3.35, 3.15),  # est
    ('2021-01-04', 2.85, 3.00, 2.80),  # est
    ('2020-05-04', 2.45, 2.60, 2.40),  # est — COVID low
    ('2019-01-07', 3.00, 3.15, 2.95),  # est
    ('2018-10-01', 3.20, 3.35, 3.15),  # est — 2018 oil spike
    ('2017-01-09', 2.80, 2.95, 2.75),  # est
    ('2016-06-27', 2.75, 2.90, 2.70),  # est — data start
]

# All rows estimated (yellow)
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('saint_vincent_and_the_grenadines')
        print("Found existing Saint Vincent and the Grenadines sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Saint Vincent and the Grenadines sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='saint_vincent_and_the_grenadines', rows=50, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Saint Vincent and the Grenadines sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: XCD/litre. Government-regulated (2.70 XCD = 1 USD, fixed).')
    print('NOTE: GPP does not currently report a valid price for SVG (Jun 2026).')
    print('NOTE: All values estimated from XCD regional patterns (Saint Lucia, Grenada).')
    print('Sources: GlobalPetrolPrices.com/Saint-Vincent-and-the-Grenadines | GoSVG')

if __name__ == '__main__':
    main()
