"""
add_japan.py
Creates/overwrites the Japan sheet in the Google Sheet.
Prices are METI (Ministry of Economy, Trade and Industry) weekly
national average pump prices in JPY per litre.

METI releases weekly petroleum statistics every Monday, covering the
average retail price across Japan for the prior week. Prices reflect
all stations regardless of brand.

FUEL TYPES:
  RON 90  — regular gasoline (レギュラー, most common)
  RON 96  — high-octane gasoline (ハイオク)
  Diesel  — auto diesel (軽油)

Yellow rows = estimated (ron96/diesel calculated from historical
~±11 JPY gap relative to ron90; only ron90 confirmed by METI).

Sources: METI (meti.go.jp), Petroleum Association of Japan (paj.gr.jp),
         e-nenpi.com, GlobalPetrolPrices.com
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
# METI national average pump prices (JPY per litre)
HEADER = ['date', 'entry', 'premium', 'diesel']

ROWS = [
    ('2026-05-26', 169.2, 180.2, 158.2),  # ron90=169.2 confirmed (GlobalPetrolPrices May-25 / METI weekly); ron96/diesel estimated ±11 JPY
    ('2026-05-19', 168.1, 179.1, 157.1),  # ron90=168.07 confirmed (GlobalPetrolPrices May-18); ron96/diesel estimated ±11 JPY
    ('2026-05-12', 169.4, 180.4, 158.4),  # ron90=169.4 confirmed (METI May-11); ron96/diesel estimated ±11 JPY
    ('2026-05-05', 168.1, 179.1, 157.1),
    ('2026-04-21', 169.5, 180.3, 158.8),
    ('2026-04-14', 167.5, 178.5, 156.5),
    ('2026-04-07', 167.4, 178.4, 156.4),
    ('2026-03-24', 177.7, 188.7, 166.7),
    ('2026-03-17', 190.8, 201.8, 178.4),
    ('2026-03-10', 161.8, 172.8, 150.8),
    ('2026-01-19', 157.5, 168.5, 146.5),
    ('2025-12-22', 158.0, 169.0, 147.0),
    ('2025-12-15', 159.5, 170.5, 148.5),
    ('2025-11-10', 173.0, 184.0, 162.0),
    ('2025-10-20', 174.5, 185.5, 163.5),
    ('2025-07-14', 176.0, 187.0, 165.0),
    ('2025-05-26', 177.6, 188.6, 166.6),
    ('2025-04-14', 186.5, 197.5, 175.5),
    ('2025-02-17', 181.0, 192.0, 170.0),
    ('2025-01-06', 177.8, 188.8, 166.8),
]

# Row 0 (May 12) is estimated for ron96/diesel
YELLOW_ROWS = [0, 1]  # rows 0 and 1 (May-19, May-12): ron96/diesel estimated ±11 JPY from ron90

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('japan')
        print("Found existing Japan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Japan sheet...")
        ws = sh.add_worksheet(title='japan', rows=50, cols=6)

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

    print(f"\n✅ Japan sheet written — {len(ROWS)} rows + header.")
    print(f"   {len(YELLOW_ROWS)} rows highlighted yellow (estimated ron96/diesel).")
    print("Prices: JPY/litre. METI weekly national average pump prices.")
    print("Sources: meti.go.jp, paj.gr.jp, GlobalPetrolPrices.com")

if __name__ == '__main__':
    main()
