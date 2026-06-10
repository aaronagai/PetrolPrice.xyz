"""
add_bhutan.py
Creates/overwrites the Bhutan sheet in the Google Sheet.
Prices are subsidized pump prices at Thimphu (Ramtokto depot) in Ngultrum (Nu/litre).

Bhutan revises prices fortnightly based on IOC import invoices.
From Apr 6, 2026, NFPSF subsidy introduced — prices are subsidized pump prices
(market rates are much higher: Nu 114.31 petrol / 174.13 diesel on Apr 6).

Yellow rows = estimated (fortnightly archives not publicly accessible in English).
Sources: BBS (bbs.bt), Kuensel Online (kuenselonline.com), STCB (stcb.bt).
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
# Thimphu / Ramtokto depot (Nu per litre) — subsidized pump prices from Apr 2026
# Unit: Nu per litre
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-05-25', 109.73, 100.77),  # confirmed — STCB / GlobalPetrolPrices May 25
    ('2026-05-01', 102.28,  98.19),  # STCB confirmed
    ('2026-04-06',  98.00,  98.31),  # NFPSF subsidy introduced; BBS confirmed
    ('2026-03-19',  85.00, 108.00),  # Pre-subsidy market rate; BBS confirmed
    ('2025-10-01',  68.00,  70.00),  # ESTIMATED
    ('2025-07-01',  65.00,  67.00),  # ESTIMATED
    ('2025-04-01',  63.00,  65.00),  # ESTIMATED
    ('2025-01-01',  62.00,  64.00),  # ESTIMATED
    ('2024-09-16',  60.54,  62.82),  # BBS confirmed
]

# 0-based indices within ROWS that need yellow highlighting (estimated)
YELLOW_ROWS = [4, 5, 6, 7]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('bhutan')
        print("Found existing Bhutan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Bhutan sheet...")
        ws = sh.add_worksheet(title='bhutan', rows=50, cols=10)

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

    print(f"\n✅ Bhutan sheet written — {len(ROWS)} rows + header.")
    print(f"   {len(YELLOW_ROWS)} rows highlighted yellow (estimated).")

if __name__ == '__main__':
    main()
