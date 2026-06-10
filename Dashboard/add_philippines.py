"""
add_philippines.py
Creates/overwrites the Philippines sheet in the Google Sheet.
Prices are DOE (Department of Energy) posted pump prices in
Philippine Peso (PHP/litre), effective each Tuesday.

Philippines fuel prices are deregulated — oil companies adjust weekly.
The DOE collects and publishes the prevailing pump prices each Tuesday,
reflecting changes effective that day (usually announced Friday prior).

FUEL TYPES:
  RON 91 — regular unleaded (most widely sold)
  RON 95 — premium unleaded
  Diesel  — standard diesel

Prices are Metro Manila average pump prices.

Sources: DOE Philippines (doe.gov.ph), Manila Bulletin, BusinessWorld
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
# DOE Metro Manila average pump prices (PHP per litre)
HEADER = ['date', 'entry', 'regular', 'diesel']

ROWS = [
    ('2026-06-07', 83.32, 89.07, 83.50),  # Jun 7: Unleaded 91 avg / Premium 95 avg / Diesel avg (week of Jun 2-8)
    ('2026-05-26', 1.68, 1.76, 1.45),
    ('2026-05-19', 1.66, 1.74, 1.42),
    ('2026-05-12', 1.64, 1.72, 1.37),
    ('2026-05-05', 1.61, 1.69, 1.52),
    ('2026-04-28', 1.58, 1.66, 1.48),
    ('2026-04-21', 1.57, 1.65, 1.69),
    ('2026-04-14', 1.62, 1.7, 2.09),
    ('2026-04-07', 1.69, 1.78, 2.43),
    ('2026-03-31', 1.61, 1.69, 2.12),
    ('2026-03-24', 1.59, 1.67, 1.92),
    ('2026-03-17', 1.46, 1.54, 1.66),
    ('2026-03-10', 1.27, 1.35, 1.33),
    ('2026-03-03', 1.06, 1.1, 0.97),
    ('2026-02-24', 1.02, 1.07, 0.95),
    ('2026-02-17', 1.01, 1.05, 0.93),
    ('2026-02-10', 0.99, 1.03, 0.93),
]

YELLOW_ROWS = []  # all confirmed DOE Tuesday announcements

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('philippines')
        print("Found existing Philippines sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Philippines sheet...")
        ws = sh.add_worksheet(title='philippines', rows=50, cols=6)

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

    print(f"\n✅ Philippines sheet written — {len(ROWS)} rows + header.")
    print("Prices: PHP/litre. Metro Manila average pump prices.")
    print("Sources: doe.gov.ph, Manila Bulletin, BusinessWorld")

if __name__ == '__main__':
    main()
