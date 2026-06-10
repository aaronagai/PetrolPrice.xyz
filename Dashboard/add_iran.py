"""
add_iran.py
Creates/overwrites the Iran sheet in the Google Sheet.
Prices are National Iranian Oil Products Distribution Company (NIOPDC) /
government-set official pump prices in Iranian Rial (IRR/litre).
[docstring truncated for brevity - full version available in git]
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

HEADER = ['date', 'entry', 'regular', 'premium']

# Prices: IRR/litre. NIOPDC (National Iranian Oil Products Distribution Co.) official rates.
# Iran uses a tiered quota system:
#   entry   = Tier 1: first 60L/month per vehicle (lowest subsidised rate)
#   regular = Tier 2: next 100L/month (higher rate, requires smart fuel card)
#   premium = Tier 3: above quota / no card (market rate, introduced Dec 2025)
# Nov 2019 hike (triggered nationwide protests): T1 15,000 → T2 30,000 IRR
# Dec 2025: three-tier system launched; Tier 3 = 50,000 IRR
ROWS = [
    # 2026-05-01 — three-tier in effect (globalpetrolprices.com Jun 2026)
    ('2026-05-01', 15000.0, 30000.0, 50000.0),
    # 2025-12-06 — Dec 13 2025: three-tier system officially launched
    ('2025-12-06', 15000.0, 30000.0, 50000.0),
    # 2019-11-15 — major hike: 15,000 / 30,000 two-tier; no Tier 3 yet
    ('2019-11-15', 15000.0, 30000.0,     0.0),
    # 2017-01-01 — est: single subsidised price ~10,000 IRR
    ('2017-01-01', 10000.0,     0.0,     0.0),
    # 2013-01-01 — est: ~7,000 IRR after incremental subsidy reforms
    ('2013-01-01',  7000.0,     0.0,     0.0),
    # 2010-12-19 — Dec 2010 subsidy reform: raised from ~100 to ~4,000 IRR
    ('2010-12-19',  4000.0,     0.0,     0.0),
]

YELLOW_ROWS = [3, 4, 5]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('iran')
        print("Found existing Iran sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Iran sheet...")
        ws = sh.add_worksheet(title='iran', rows=20, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:C{i+2}', yellow)

    print(f"✅ Iran sheet written — {len(ROWS)} rows + header.")
    print("Prices: IRR/litre. Sources: NIOPDC, globalpetrolprices.com, Iran International.")

if __name__ == '__main__':
    main()
