"""
add_iraq.py
Creates/overwrites the Iraq sheet in the Google Sheet.
Prices are State Organization for Marketing of Oil (SOMO) official pump
prices in Iraqi Dinar (IQD/litre).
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

# Prices: IQD/litre. Iraq Ministry of Oil / SOMO official pump prices.
# Iraq has one main retail gasoline grade (95 octane) sold at ~850 IQD/litre.
# Diesel is heavily subsidised for transport/agriculture.
# IQD/USD rate: ~1,190 pre-Feb 2023; ~1,310 post-Feb 2023 revaluation.
ROWS = [
    # 2026-05-25 — confirmed: globalpetrolprices.com May 2026
    ('2026-05-25', 850.0, 850.0, 750.0),
    # 2026-04-06 — unchanged (prices stable Q1–Q2 2026)
    ('2026-04-06', 850.0, 850.0, 750.0),
    # 2026-03-30
    ('2026-03-30', 850.0, 850.0, 750.0),
    # 2025-12-01
    ('2025-12-01', 850.0, 850.0, 750.0),
    # 2025-06-02
    ('2025-06-02', 850.0, 850.0, 750.0),
    # 2024-06-01 — 850 IQD established as standard gasoline price
    ('2024-06-01', 850.0, 850.0, 700.0),
    # 2023-01-02 — post-revaluation (IQD/USD moved to 1310)
    ('2023-01-02', 650.0, 850.0, 600.0),
    # 2020-06-01 — est (IQD/USD ~1190; subsidised diesel low)
    ('2020-06-01', 450.0, 700.0, 400.0),
    # 2018-01-08 — est
    ('2018-01-08', 450.0, 700.0, 400.0),
    # 2016-01-01 — est (post-oil-crash; fuel heavily subsidised)
    ('2016-01-01', 450.0, 700.0, 400.0),
]

YELLOW_ROWS = [6, 7, 8, 9]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('iraq')
        print("Found existing Iraq sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Iraq sheet...")
        ws = sh.add_worksheet(title='iraq', rows=25, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:D{i+2}', yellow)

    print(f"✅ Iraq sheet written — {len(ROWS)} rows + header.")
    print("Prices: IQD/litre. Sources: globalpetrolprices.com, Iraq Ministry of Oil.")

if __name__ == '__main__':
    main()
