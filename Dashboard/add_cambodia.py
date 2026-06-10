"""
add_cambodia.py
Creates/overwrites the Cambodia sheet in the Google Sheet.
Prices are official MPSC (Ministry of Mines and Energy) pump prices
in Cambodian Riel (KHR/litre).

Cambodia prices are adjusted regularly by the government based on
global crude benchmarks and import costs. The MPSC issues directives
setting maximum retail prices for petroleum products at stations.

FUEL TYPES:
  RON 92  — regular unleaded (most common)
  Diesel  — standard diesel (DO)

Prices quoted are the government-notified maximum retail prices.

Sources: MPSC Cambodia (mme.gov.kh), Khmer Times, Phnom Penh Post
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
# Ministry of Commerce maximum retail prices (KHR per litre, rounded to nearest 50)
# Confirmed: Min. Commerce announcements via Khmer Times
# Tariff-shock period (Apr 7-10): diesel spiked to ~8200 KHR (Facebook/PhnomPenhPost confirms 8200→6900 cut)
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-05-30', 5300, 5550),  # [est] unchanged — no new directive
    ('2026-05-27', 5300, 5550),  # [est] unchanged
    ('2026-05-24', 5300, 5550),  # [est] unchanged
    ('2026-05-23', 5300, 5550),  # [est] unchanged
    ('2026-05-22', 5300, 5550),  # [est] unchanged
    ('2026-05-21', 5300, 5550),  # [est] unchanged
    ('2026-05-20', 5300, 5550),  # confirmed unchanged — Min. Commerce May 7
    ('2026-05-13', 5300, 5550),  # confirmed unchanged
    ('2026-05-06', 5300, 5550),  # confirmed — Min. Commerce May 7: RON92 5300, Diesel 5550
    ('2026-04-29', 5150, 5650),  # confirmed — Min. Commerce Apr 29
    ('2026-04-14', 5000, 5400),  # confirmed — Min. Commerce Apr 25: RON92 5000 (from 5700), Diesel 5400
    ('2026-04-10', 5200, 6900),  # est — rapid diesel cut (PhnomPenhPost: 8200→6900)
    ('2026-04-07', 5700, 8200),  # est — tariff shock peak; diesel confirmed ~8200 KHR
    ('2026-04-01', 5500, 7500),  # est
    ('2026-03-26', 5500, 7100),  # est
    ('2026-03-20', 5400, 6700),  # est
    ('2026-03-11', 5200, 6000),  # est
    ('2026-03-08', 4400, 5150),  # est
    ('2026-01-01', 3850, 3750),  # est baseline
]

YELLOW_ROWS = [0, 1, 2, 3, 4, 5, 11, 12, 13, 14, 15, 16, 17, 18]  # estimated rows

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('cambodia')
        print("Found existing Cambodia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Cambodia sheet...")
        ws = sh.add_worksheet(title='cambodia', rows=50, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:D500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:C{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Cambodia sheet written — {len(ROWS)} rows + header.")
    print("Prices: KHR/litre. Government maximum retail prices.")
    print("Sources: mme.gov.kh, Khmer Times, Phnom Penh Post")

if __name__ == '__main__':
    main()
