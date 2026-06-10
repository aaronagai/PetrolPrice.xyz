"""
add_tajikistan.py
Creates/overwrites the Tajikistan sheet in the Google Sheet.
Prices are Dushanbe pump prices in Tajikistani Somoni (TJS/litre).

Tajikistan uses Russian-style AI grading: AI-92 (standard), AI-95.
Over 70% of fuel is imported from Russia; prices are market-driven with
no formal state regulation. Tajikistan consistently has the highest fuel
prices in Central Asia (CaspianPost).

PRICING NOTES:
- Oct 2025: Ukrainian strikes on Russian refineries drove AI-92 up 3.68%,
  diesel up 5.58% (Hydrocarbonprocessing confirmed).
- Early Mar 2026: AI-92 = 9.5 TJS/L, diesel = 10.4 TJS/L (Asia Plus).
- Apr 24, 2026: Middle East war drove prices up 8.9% — AI-92 to 10.3,
  diesel to 11.3 TJS/L (Asia Plus confirmed).
- Note: prices in central Dushanbe traditionally higher than outskirts.

Yellow rows = estimated (no confirmed source for that data point).
Sources: Asia Plus (asiaplus.news), Times of Central Asia (timesca.com),
         Hydrocarbonprocessing.com, CaspianPost.com, GlobalPetrolPrices.com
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
# Dushanbe pump prices (TJS per litre)
# AI-92 = standard grade
# Unit: TJS per litre
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-04-24', 10.30, 11.30),  # Middle East war +8.9%; Asia Plus confirmed
    ('2026-03-01',  9.50, 10.40),  # Pre-spike baseline; Asia Plus confirmed
    ('2025-10-01',  9.20, 10.00),  # ESTIMATED (Ukrainian refinery strikes context)
    ('2025-04-01',  8.90,  9.60),  # ESTIMATED
    ('2025-01-01',  8.70,  9.40),  # ESTIMATED
]

# 0-based indices within ROWS that need yellow highlighting (estimated)
YELLOW_ROWS = [2, 3, 4]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('tajikistan')
        print("Found existing Tajikistan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Tajikistan sheet...")
        ws = sh.add_worksheet(title='tajikistan', rows=50, cols=10)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:D500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:C{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Tajikistan sheet written — {len(ROWS)} rows + header.")
    print(f"   {len(YELLOW_ROWS)} rows highlighted yellow (estimated).")
    print("AI-92 = standard grade. Prices: Dushanbe (central city, higher than outskirts).")
    print("Sources: Asia Plus, Times of Central Asia, Hydrocarbonprocessing, GlobalPetrolPrices")

if __name__ == '__main__':
    main()
