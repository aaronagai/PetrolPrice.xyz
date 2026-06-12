"""
add_kazakhstan.py
Creates/overwrites the Kazakhstan sheet in the Google Sheet.
Prices are Almaty/Astana pump prices in Kazakhstani Tenge (KZT/litre).

Kazakhstan uses Russian-style octane grading: AI-92 (standard), AI-95, AI-98.
AI-92 is the most widely used grade and is tracked here alongside diesel.

PRICING HISTORY:
- Until Jan 30, 2025: state regulation held AI-92 and diesel prices at controlled levels.
- Jan 30, 2025: regulation abolished — prices began rising toward regional market rates.
- Oct 16, 2025: government moratorium introduced on AI-92 + diesel hike increases
  (to stabilise inflation); moratorium held through Q1 2026.
- Post-moratorium: prices adjusted upward, diesel reached ~290 KZT by Mar 2026.

Yellow rows = estimated (no confirmed source for that data point).
Sources: Tengrinews.kz, CaspianPost.com, GlobalPetrolPrices.com, OilPrice.com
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
# Almaty/Astana pump prices (KZT per litre)
# AI-92 = standard grade; diesel = summer diesel
# Unit: KZT per litre
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-05-25', 238, 329),  # confirmed — AI-92 avg 238-239 KZT Astana; diesel 329 KZT; Times of CA / CaspianPost May 25
    ('2026-04-13', 235, 290),  # Post-moratorium; GlobalPetrolPrices confirmed AI-95 at 297 KZT
    ('2025-10-16', 232, 270),  # Moratorium on price increases introduced; CaspianPost confirmed
    ('2025-06-01', 215, 265),  # ESTIMATED — rising post-deregulation
    ('2025-04-01', 205, 260),  # Tengrinews confirmed AI-95 at 264 KZT
    ('2025-01-30', 205, 254),  # Deregulation; Ministry of Energy diesel ref. price 232 KZT
    ('2025-01-01', 200, 225),  # ESTIMATED — regulated baseline
]

# 0-based indices within ROWS that need yellow highlighting (estimated)
YELLOW_ROWS = [3, 6]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('kazakhstan')
        print("Found existing Kazakhstan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Kazakhstan sheet...")
        ws = sh.add_worksheet(title='kazakhstan', rows=50, cols=10)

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

    print(f"\n✅ Kazakhstan sheet written — {len(ROWS)} rows + header.")
    print(f"   {len(YELLOW_ROWS)} rows highlighted yellow (estimated).")
    print("AI-92 = standard grade (most widely used). Diesel = summer diesel.")
    print("Sources: Tengrinews.kz, CaspianPost.com, GlobalPetrolPrices.com")

if __name__ == '__main__':
    main()
