"""
add_saintkittsandnevis.py
Creates/overwrites the Saint Kitts and Nevis sheet in the Google Sheet.
Prices are government-regulated pump prices in East Caribbean Dollar (XCD/litre).

Saint Kitts and Nevis fuel pricing:
  Saint Kitts and Nevis uses the East Caribbean Dollar (XCD), permanently
  pegged at 2.70 XCD per USD. GlobalPetrolPrices.com reports no current
  price data for Saint Kitts and Nevis (0.000 as of Jun 2026). All values
  are estimated from XCD regional island patterns.

  Saint Kitts is one of the smallest nations in the Caribbean by area and
  population (~53,000). Fuel is imported and prices are government-regulated.

  Grades tracked:
    Unleaded 95 → 'regular'
    Premium (est. regular + XCD 0.15) → 'premium'
    Diesel → 'diesel' (estimated)

  NOTE: All rows estimated. No current or historical GPP data available.
    Values estimated from XCD regional island patterns.

Currency: XCD (East Caribbean Dollar) per litre; 2.70 XCD = 1 USD (fixed).

Sources:
  GlobalPetrolPrices.com/Saint-Kitts-and-Nevis (no current data)
  Government of Saint Kitts and Nevis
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
    # ── 2026 — estimated ──────────────────────────────────────────────────────
    ('2026-06-01', 3.68, 3.83, 3.65),  # est — regional XCD estimate; GPP shows no data
    ('2026-01-01', 3.50, 3.65, 3.48),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-06-01', 3.42, 3.57, 3.40),  # est
    ('2025-01-01', 3.38, 3.53, 3.35),  # est
    # ── Historical ────────────────────────────────────────────────────────────
    ('2024-01-08', 3.30, 3.45, 3.28),  # est
    ('2023-01-02', 3.50, 3.65, 3.48),  # est
    ('2022-07-04', 3.90, 4.05, 3.88),  # est — Ukraine war spike
    ('2022-01-03', 3.20, 3.35, 3.18),  # est
    ('2021-01-04', 2.88, 3.03, 2.85),  # est
    ('2020-05-04', 2.48, 2.63, 2.45),  # est — COVID low
    ('2019-01-07', 2.98, 3.13, 2.95),  # est
    ('2018-10-01', 3.18, 3.33, 3.15),  # est
    ('2017-01-09', 2.78, 2.93, 2.75),  # est
    ('2016-06-27', 2.70, 2.85, 2.68),  # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('saint_kitts_and_nevis')
        print("Found existing Saint Kitts and Nevis sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Saint Kitts and Nevis sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='saint_kitts_and_nevis', rows=50, cols=6)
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

    print(f'\n✅ Saint Kitts and Nevis sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: XCD/litre. Government-regulated (2.70 XCD = 1 USD).')
    print('NOTE: GPP reports no current price data for Saint Kitts (0.000 Jun 2026).')
    print('NOTE: All values estimated from XCD regional island patterns.')
    print('Sources: GlobalPetrolPrices.com/Saint-Kitts-and-Nevis | Government of SKN')

if __name__ == '__main__':
    main()
