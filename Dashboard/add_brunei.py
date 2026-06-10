"""
add_brunei.py
Creates/overwrites the Brunei sheet in the Google Sheet.
Prices are official BSM (Brunei Shell Marketing) pump prices in
Brunei Dollar (BND/litre).

Brunei has two distinct fuel tiers:
  1. Government-subsidised fuels — fixed prices, extremely stable:
       Gasoline (RON 95):  BND 0.36/L
       Gasoline Premium:   BND 0.53/L
       Diesel:             BND 0.31/L
     These have not changed since at least 2010.
  2. Shell V-Power fuels — unsubsidised, market-linked, reviewed
     periodically by BSM:
       V-Power Gasoline (RON 98+)
       V-Power Diesel
     Prices surged significantly from Apr 2026 due to Hormuz shock
     and global crude volatility.

Foreign-registered vehicles are restricted to V-Power fuels only
(as of Apr 8, 2026 — Department of Energy directive).

Yellow rows = monthly snapshots (no confirmed change announcement
for that specific date; price carried from prior period).

Sources: BSM (bsm.com.bn), BSM Instagram/Facebook @bruneishellmarketing,
         GlobalPetrolPrices.com, Energypedia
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

# ── Data (latest first) ───────────────────────────────────────────────────────
# BSM pump prices (BND per litre)
# Subsidised: gasoline=0.36, gasoline_premium=0.53, diesel=0.31 (unchanged for years)
# V-Power: market-linked, reviewed periodically by BSM
# Unit: BND per litre
HEADER = ['date', 'regular', 'premium', 'premium_2', 'diesel', 'diesel_plus']

ROWS = [
    ('2026-05-30', 0.36, 0.53, 1.49, 0.31, 2.39),  # [est] unchanged — BSM govt prices fixed; no new announcement found
    ('2026-04-21', 0.36, 0.53, 1.49, 0.31, 2.39),  # BSM confirmed; V-Power slight drop
    ('2026-04-07', 0.36, 0.53, 1.53, 0.31, 2.46),  # BSM confirmed; V-Power peak
    ('2026-04-01', 0.36, 0.53, 1.33, 0.31, 1.99),  # BSM confirmed; Hormuz shock surge
    ('2026-03-13', 0.36, 0.53, 0.95, 0.31, 0.95),  # BSM confirmed; V-Power gas up from 0.85
    ('2026-03-06', 0.36, 0.53, 0.85, 0.31, 0.95),  # Confirmed; pre-Mar-13 level
    ('2026-03-01', 0.36, 0.53, 0.85, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2026-02-01', 0.36, 0.53, 0.85, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2026-01-01', 0.36, 0.53, 0.85, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-12-01', 0.36, 0.53, 0.79, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-11-01', 0.36, 0.53, 0.79, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-10-06', 0.36, 0.53, 0.79, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-09-01', 0.36, 0.53, 0.88, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-08-01', 0.36, 0.53, 0.88, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-07-01', 0.36, 0.53, 0.88, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-06-01', 0.36, 0.53, 0.88, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-05-01', 0.36, 0.53, 0.88, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-04-01', 0.36, 0.53, 0.88, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-03-01', 0.36, 0.53, 0.88, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-02-01', 0.36, 0.53, 0.88, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
    ('2025-01-01', 0.36, 0.53, 0.88, 0.31, 0.95),  # ESTIMATED (monthly snapshot)
]

# 0-based indices within ROWS that need yellow highlighting (estimated/snapshots)
YELLOW_ROWS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('brunei')
        print("Found existing Brunei sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Brunei sheet...")
        ws = sh.add_worksheet(title='brunei', rows=50, cols=10)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:G500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:F{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Brunei sheet written — {len(ROWS)} rows + header.")
    print(f"   {len(YELLOW_ROWS)} rows highlighted yellow (monthly snapshots / estimated).")
    print("Subsidised prices: gasoline=0.36, premium=0.53, diesel=0.31 BND/L (unchanged for years).")
    print("V-Power prices: market-linked, reviewed periodically by BSM.")
    print("Sources: bsm.com.bn, @bruneishellmarketing, GlobalPetrolPrices.com")

if __name__ == '__main__':
    main()
