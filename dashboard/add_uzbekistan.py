"""
add_uzbekistan.py
Creates/overwrites the Uzbekistan sheet in the Google Sheet.
Prices are Tashkent retail pump prices in Uzbekistani Soum (UZS/litre).

Uzbekistan uses Russian-style AI grading: AI-92 (standard), AI-95, AI-98.
AI-80 was phased out in Dec 2025; AI-92 is now the standard grade.
Uzbekneftegaz is the state oil & gas company controlling wholesale exchange prices;
retail pump prices set by stations vary within a range.

PRICING NOTES:
- Prices have risen steadily through 2025 despite falling global crude prices,
  driven by domestic supply constraints and inflation (kun.uz, Aug 2025).
- Aug 11, 2025: Uzbekneftegaz cut exchange price 2% to 9,400 soum/L; retail ~10,800.
- Oct 2025: Wide retail range 10,500–13,700 soum/L depending on station/grade.
- Mar 2026: Diesel hit 12,369 soum/L (GlobalPetrolPrices confirmed).
- Apr 2026: AI-92 on commodity exchange hit record highs (+4.8% Mar–Apr).
- Apr 22, 2026: Uzbekneftegaz confirmed reserves sufficient amid global spike.

Yellow rows = estimated (no confirmed source for that data point).
Sources: kun.uz, gazeta.uz, CaspianPost.com, AKIpress, GlobalPetrolPrices.com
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
# Tashkent retail pump prices (UZS per litre)
# AI-92 = standard grade (AI-80 phased out Dec 2025)
# Unit: UZS per litre
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-04-06', 13600, 13200),  # Record high; AKIpress/CaspianPost confirmed
    ('2026-03-02', 12500, 12370),  # Diesel 12,369 soum confirmed; GlobalPetrolPrices
    ('2025-08-11', 10800, 10300),  # Post Uzbekneftegaz 2% cut; kun.uz confirmed
    ('2025-04-01', 10100,  9600),  # ESTIMATED
    ('2025-01-01',  9200,  8700),  # ESTIMATED
]

# 0-based indices within ROWS that need yellow highlighting (estimated)
YELLOW_ROWS = [3, 4]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('uzbekistan')
        print("Found existing Uzbekistan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Uzbekistan sheet...")
        ws = sh.add_worksheet(title='uzbekistan', rows=50, cols=10)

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

    print(f"\n✅ Uzbekistan sheet written — {len(ROWS)} rows + header.")
    print(f"   {len(YELLOW_ROWS)} rows highlighted yellow (estimated).")
    print("AI-92 = standard grade (AI-80 phased out Dec 2025). Prices: Tashkent retail.")
    print("Sources: kun.uz, gazeta.uz, CaspianPost.com, AKIpress, GlobalPetrolPrices.com")

if __name__ == '__main__':
    main()
