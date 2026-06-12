"""
add_vatican.py
Creates/overwrites the Vatican sheet in the Google Sheet.
Prices are pump prices in Euro (EUR/litre).

Vatican fuel pricing:
  Vatican City is a sovereign micro-state within Rome. It uses the Euro.
  Vatican has a private fuel station (located near the Vatican walls,
  accessible to Vatican employees and diplomats) that sells fuel at
  subsidised prices — reportedly 15-20% below Italian retail prices.

  Vatican fuel prices are NOT publicly tracked by any data provider.
  There is no meaningful "retail" fuel market in Vatican (it has fewer
  than 1,000 residents). Prices here are estimated as Italian retail
  prices minus approximately EUR 0.20-0.25 (subsidy discount).

  This sheet exists for completeness; all data is highly estimated.

  Grades tracked:
    Benzina (RON 95) → 'regular'
    Benzina 98       → premium; est. as regular + EUR 0.10 → 'premium'
    Gasolio          → 'diesel'

  NOTE: Vatican fuel is for Vatican employees/diplomats only; not available
    to the general public. All values are approximate.

Currency: EUR per litre.

Sources:
  Estimated from Italian retail – subsidy adjustment (~EUR 0.20-0.25)
  Media reports on Vatican City fuel station (Autorimessa Vaticana)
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
    # ── Estimated: Italian retail – ~EUR 0.22 subsidy discount ───────────────
    ('2026-05-25', 1.640, 1.740, 1.660),  # est — Italy ~1.86; Vatican subsidised
    ('2026-04-06', 1.700, 1.800, 1.760),  # est — Italy ~1.92 (Hormuz peak)
    ('2026-01-05', 1.390, 1.490, 1.410),  # est
    ('2025-06-02', 1.360, 1.460, 1.380),  # est
    ('2025-01-06', 1.420, 1.520, 1.440),  # est
    ('2024-01-08', 1.500, 1.600, 1.520),  # est
    ('2023-01-02', 1.560, 1.660, 1.580),  # est
    ('2022-07-04', 1.870, 1.970, 1.890),  # est — Ukraine war peak
    ('2022-01-03', 1.430, 1.530, 1.450),  # est
    ('2021-01-04', 1.110, 1.210, 1.100),  # est
    ('2020-05-04', 0.830, 0.930, 0.820),  # est — COVID low
    ('2019-01-07', 1.290, 1.390, 1.270),  # est
    ('2016-01-04', 1.060, 1.160, 0.990),  # est — post-oil crash
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('vatican')
        print("Found existing Vatican sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Vatican sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='vatican', rows=40, cols=6)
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

    print(f'\n✅ Vatican sheet written — {len(ROWS)} rows + header.')
    print('Prices: EUR/litre. Private subsidised station; NOT public retail.')
    print('NOTE: All values highly estimated (Italian retail minus ~EUR 0.22 subsidy).')
    print('NOTE: Vatican fuel station is for Vatican employees/diplomats only.')
    print('Sources: Italian EC Oil Bulletin – subsidy discount | Autorimessa Vaticana reports')

if __name__ == '__main__':
    main()
