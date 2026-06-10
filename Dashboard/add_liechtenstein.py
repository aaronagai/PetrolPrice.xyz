"""
add_liechtenstein.py
Creates/overwrites the Liechtenstein sheet in the Google Sheet.
Prices are pump prices in Swiss Franc (CHF/litre).

Liechtenstein fuel pricing:
  Liechtenstein uses the Swiss Franc (CHF) and is in a customs union
  with Switzerland. Fuel prices are essentially identical to Swiss prices.
  For consistency, prices here are estimated from the Switzerland data
  (add_switzerland.py) with negligible difference.

  Grades tracked:
    Bleifrei 95 (RON 95 E10) → 'regular'
    Bleifrei 98 (RON 98 E5)  → premium; est. as regular + CHF 0.10 → 'premium'
    Diesel (Diesel)          → 'diesel'

  NOTE: All rows estimated — same as Switzerland (customs union, same prices).
  NOTE: Switzerland May 25 2026: CHF 1.920 regular; CHF 2.130 diesel.

Currency: CHF (Swiss Franc) per litre. CHF ≈ 0.93 EUR.

Sources:
  add_switzerland.py data (customs union; prices essentially identical)
  GlobalPetrolPrices.com/Liechtenstein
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
    # ── Estimated from Switzerland data (customs union — same prices) ─────────
    ('2026-05-25', 1.920, 2.020, 2.130),  # est — confirmed Switzerland price
    ('2026-04-06', 1.980, 2.080, 2.290),  # est — Switzerland Hormuz peak
    ('2026-01-05', 1.750, 1.850, 1.930),  # est
    ('2025-06-02', 1.700, 1.800, 1.860),  # est
    ('2025-01-06', 1.760, 1.860, 1.950),  # est
    ('2024-01-08', 1.800, 1.900, 1.980),  # est
    ('2023-01-02', 1.870, 1.970, 2.060),  # est
    ('2022-07-04', 2.200, 2.300, 2.380),  # est — Ukraine war peak
    ('2022-01-03', 1.680, 1.780, 1.780),  # est
    ('2021-01-04', 1.340, 1.440, 1.350),  # est
    ('2020-05-04', 1.060, 1.160, 1.090),  # est — COVID low
    ('2019-01-07', 1.550, 1.650, 1.570),  # est
    ('2018-10-01', 1.750, 1.850, 1.790),  # est — 2018 oil spike
    ('2016-01-04', 1.140, 1.240, 1.180),  # est — post-oil-crash
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('liechtenstein')
        print("Found existing Liechtenstein sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Liechtenstein sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='liechtenstein', rows=40, cols=6)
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

    print(f'\n✅ Liechtenstein sheet written — {len(ROWS)} rows + header.')
    print('Prices: CHF/litre. Customs union with Switzerland — prices essentially identical.')
    print('Sources: Switzerland data (customs union) | GlobalPetrolPrices.com/Liechtenstein')

if __name__ == '__main__':
    main()
