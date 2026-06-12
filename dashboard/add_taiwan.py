"""
add_taiwan.py
Creates/overwrites the Taiwan sheet in the Google Sheet.
Prices are CPC Corporation (中油) and Formosa Petrochemical (台塑)
weekly pump prices in New Taiwan Dollar (TWD/litre).

Taiwan fuel prices are adjusted weekly (Monday) by CPC and Formosa
based on international crude benchmarks. Prices shown are CPC's
nationwide standard pump prices (before station discounts).

FUEL TYPES:
  RON 92  — regular unleaded (92無鉛汽油)
  RON 95  — premium unleaded (95無鉛汽油, most popular)
  RON 98  — super premium (98無鉛汽油)
  Diesel  — auto diesel (超柴)

Sources: CPC Corporation (cpc.com.tw), Formosa Petrochemical,
         Ministry of Economic Affairs (moeaboe.gov.tw)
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
# CPC Corporation weekly pump prices (TWD per litre)
HEADER = ['date', 'entry', 'regular', 'premium', 'diesel']

ROWS = [
    ('2026-06-01', 32.4, 33.9, 35.9, 31.0),  # unchanged (CPC historical prices page confirmed Jun-1; same since Apr-20)
    ('2026-05-25', 32.4, 33.9, 35.9, 31.0),  # unchanged (CPC confirmed)
    ('2026-05-19', 32.4, 33.9, 35.9, 31.0),  # unchanged for 7+ consecutive weeks (Taipei Times May-18 confirmed)
    ('2026-05-05', 32.4, 33.9, 35.9, 31.0),
    ('2026-03-30', 32.4, 33.9, 35.9, 31.0),
    ('2026-03-23', 30.7, 32.2, 34.2, 29.5),
    ('2026-03-09', 28.9, 30.4, 32.4, 28.1),
    ('2026-03-03', 27.4, 28.9, 30.9, 27.1),
    ('2026-02-09', 26.8, 28.3, 30.3, 25.7),
    ('2025-12-22', 26.4, 27.9, 29.9, 24.8),
    ('2025-12-15', 26.8, 28.3, 30.3, 25.2),
    ('2025-12-08', 27.2, 28.7, 30.7, 25.6),
    ('2025-07-07', 27.1, 28.6, 30.6, 25.5),
    ('2025-05-05', 27.2, 28.7, 30.7, 25.5),
    ('2025-02-17', 28.3, 29.8, 31.8, 26.9),
    ('2025-01-06', 28.3, 29.8, 31.8, 26.8),
]

YELLOW_ROWS = []  # all confirmed CPC weekly adjustments

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('taiwan')
        print("Found existing Taiwan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Taiwan sheet...")
        ws = sh.add_worksheet(title='taiwan', rows=50, cols=8)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:F500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:E{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Taiwan sheet written — {len(ROWS)} rows + header.")
    print("Prices: TWD/litre. CPC Corporation weekly pump prices.")
    print("Sources: cpc.com.tw, Formosa Petrochemical, moeaboe.gov.tw")

if __name__ == '__main__':
    main()
