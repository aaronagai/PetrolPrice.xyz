"""
add_turkmenistan.py
Creates/overwrites the Turkmenistan sheet in the Google Sheet.
Prices are official state-regulated pump prices in Turkmenistani New Manat (TMT/litre).

Turkmenistan is a major natural gas exporter with one of the most heavily
subsidised and government-controlled fuel markets in the world. Prices are
set by the state and have not changed since a 50% hike in February 2018:
  A-80: 1.15 TMT | AI-92: 1.35 TMT | AI-95: 1.50 TMT | Diesel: 1.00 TMT

These prices apply at all state petrol stations nationwide (Ashgabat and regions).
Foreign/commercial truck rates are entirely different (reported ~$6/L in Apr 2026).

Sources: Azernews.az, oilgas.gov.tm, GlobalPetrolPrices.com, Energypedia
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
# State-regulated pump prices (TMT per litre) — nationwide, all stations
# AI-92 = standard grade; AI-95 = premium; Diesel = 1.00 TMT (all unchanged since Feb 2018)
# Unit: TMT per litre
HEADER = ['date', 'entry', 'regular', 'diesel']

ROWS = [
    ('2026-05-04', 1.35, 1.50, 1.00),  # Confirmed unchanged; GlobalPetrolPrices
    ('2025-09-29', 1.35, 1.50, 1.00),  # Confirmed unchanged; GlobalPetrolPrices
    ('2025-01-01', 1.35, 1.50, 1.00),  # Stable since Feb 2018 hike
    ('2018-02-01', 1.35, 1.50, 1.00),  # Last price change; +50% hike from 0.94/1.00/0.67
]

# No yellow rows — all prices state-regulated and confirmed
YELLOW_ROWS = []

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('turkmenistan')
        print("Found existing Turkmenistan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Turkmenistan sheet...")
        ws = sh.add_worksheet(title='turkmenistan', rows=50, cols=10)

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

    print(f"\n✅ Turkmenistan sheet written — {len(ROWS)} rows + header.")
    print("Prices state-regulated, frozen since Feb 2018. Applies to all domestic stations.")
    print("⚠️  Foreign/commercial truck prices are entirely different (~$6/L reported Apr 2026).")
    print("Sources: Azernews, oilgas.gov.tm, GlobalPetrolPrices.com")

if __name__ == '__main__':
    main()
