"""
add_saudi.py
Creates/overwrites the Saudi Arabia sheet in the Google Sheet.
Prices are Saudi Aramco official pump prices in
Saudi Riyal (SAR/litre).

Saudi Arabia's fuel pricing:
  Gasoline (RON 91 & 95) — fixed by government price cap since mid-2018/2019.
  The cap was formalised in 2021 and prices have remained frozen since at
  SAR 2.18 (RON 91) and SAR 2.33 (RON 95).

  Diesel — reviewed by Aramco annually on January 1 each year.
  Diesel has risen sharply since 2022 as subsidies were reduced.

FUEL TYPES:
  RON 91  — economy unleaded (most widely used, cheapest grade)
  RON 95  — premium unleaded
  Diesel  — auto diesel (annual price set by Aramco)

Price rows represent effective dates (annual for diesel; gasoline
currently unchanged year-on-year since 2019).

Sources: Saudi Aramco (aramco.com/retail-fuels), Saudi Gazette,
         Gulf Business, MEES, Arab News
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
# Saudi Aramco official pump prices (SAR per litre)
# Date = effective date (Jan 1 for diesel annual reviews;
#        gasoline capped and unchanged year-on-year since ~2019)
HEADER = ['date', 'entry', 'regular', 'diesel']

ROWS = [
    # 2026 — diesel raised 7.8% on Jan 1, 2026 (annual review)
    ('2026-01-01', 2.18, 2.33, 1.79),
    # 2025 — diesel raised 44% on Jan 1, 2025 (annual review)
    ('2025-01-01', 2.18, 2.33, 1.66),
    # 2024 — diesel raised 53% on Jan 1, 2024 (annual review)
    ('2024-01-01', 2.18, 2.33, 1.15),
    # 2023 — diesel raised ~19% on Jan 1, 2023 (annual review)
    ('2023-01-01', 2.18, 2.33, 0.75),
    # 2022 — gasoline cap in place; diesel at floor level
    ('2022-01-01', 2.18, 2.33, 0.63),
]

YELLOW_ROWS = []  # all confirmed Aramco official prices

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('saudi_arabia')
        print("Found existing Saudi Arabia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Saudi Arabia sheet...")
        ws = sh.add_worksheet(title='saudi_arabia', rows=30, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:D{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Saudi Arabia sheet written — {len(ROWS)} rows + header.")
    print("Prices: SAR/litre. Aramco official pump prices.")
    print("Note: RON 91/95 frozen by government cap since ~2019. Diesel adjusted annually on Jan 1.")
    print("Sources: aramco.com, saudigazette.com, arabnews.com")

if __name__ == '__main__':
    main()
