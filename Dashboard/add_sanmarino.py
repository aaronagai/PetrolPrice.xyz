"""
add_sanmarino.py
Creates/overwrites the San Marino sheet in the Google Sheet.
Prices are pump prices in Euro (EUR/litre).

San Marino fuel pricing:
  San Marino is a micro-state entirely surrounded by Italy. It uses the
  Euro and has a customs union with Italy. Fuel prices closely mirror
  Italian prices, with San Marino traditionally having a minor discount
  due to lower excise duty (attracting Rimini-area fuel tourism).

  San Marino is NOT covered by the EC Weekly Oil Bulletin.
  Prices here are estimated from Italian EC Oil Bulletin prices
  with a small downward adjustment (~EUR 0.03-0.05 below Italy).

  Grades tracked:
    Super 95 (E10) → 'regular'
    Super 98 (E5)  → premium; est. as regular + EUR 0.10 → 'premium'
    Gasolio (Diesel) → 'diesel'

  NOTE: All values estimated based on Italian prices minus ~EUR 0.04.

Currency: EUR per litre.

Sources:
  Italian EC Oil Bulletin (proxy); GlobalPetrolPrices.com/San-Marino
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

ROWS = [
    # ── Estimated from Italian EC Oil Bulletin data – ~EUR 0.04 ───────────────
    ('2026-05-25', 1.840, 1.940, 1.860),  # est — Italy ~1.88/1.90
    ('2026-04-06', 1.910, 2.010, 1.980),  # est — Italy Hormuz peak ~1.95
    ('2026-01-05', 1.590, 1.690, 1.610),  # est
    ('2025-06-02', 1.560, 1.660, 1.580),  # est
    ('2025-01-06', 1.620, 1.720, 1.650),  # est
    ('2024-01-08', 1.700, 1.800, 1.730),  # est
    ('2023-01-02', 1.760, 1.860, 1.790),  # est
    ('2022-07-04', 2.060, 2.160, 2.090),  # est — Ukraine war peak
    ('2022-01-03', 1.620, 1.720, 1.640),  # est
    ('2021-01-04', 1.310, 1.410, 1.300),  # est
    ('2020-05-04', 1.020, 1.120, 1.000),  # est — COVID low
    ('2019-01-07', 1.490, 1.590, 1.470),  # est
    ('2018-10-01', 1.660, 1.760, 1.640),  # est — 2018 oil spike
    ('2016-01-04', 1.260, 1.360, 1.190),  # est — post-oil crash
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('san_marino')
        print("Found existing San Marino sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new San Marino sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='san_marino', rows=40, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1); time.sleep(wait)
                else:
                    raise

    time.sleep(1)
    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)
    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ San Marino sheet written — {len(ROWS)} rows + header.')
    print('Prices: EUR/litre. All estimated from Italian prices minus ~EUR 0.04.')
    print('Sources: Italian EC Oil Bulletin (proxy) | GlobalPetrolPrices.com/San-Marino')

if __name__ == '__main__':
    main()
