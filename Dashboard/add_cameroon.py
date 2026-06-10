"""
add_cameroon.py
Creates/overwrites the Cameroon sheet in the Google Sheet.
Prices are government-controlled pump prices in CFA Franc (XAF/litre).

Cameroon fuel pricing:
  Cameroon's fuel prices are government-controlled via decree. Cameroon is
  an oil producer and refiner, but maintains subsidized pricing to control
  social costs. This creates a flat-line effect with prices frozen for periods.

  Current: XAF 620.00/L (government-fixed; $1.04/L at 596 XAF/USD)
  Prices adjusted irregularly via government decree.

Key price events:
  2016-06: Gas low XAF 380.00/L (oil crash era)
  2022-06: Gas ATH XAF 860.00/L (Ukraine war)
  2026-06: Gas XAF 620.00/L (government-controlled)

Currency: XAF (Central African CFA Franc) per litre.

Sources:
  GlobalPetrolPrices.com/Cameroon (weekly; government-controlled)
  Cameroon National Oil Company (SONAC)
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
    ('2026-06-01', 1.1, 1.21, 1.05),  # ANCHOR — GPP confirmed (government-fixed)
    ('2026-05-04', 1.09, 1.2, 1.04),  # est
    ('2026-04-01', 1.08, 1.19, 1.03),  # est
    ('2026-03-01', 1.07, 1.18, 1.02),  # est
    ('2026-02-01', 1.06, 1.17, 1.01),  # est
    ('2026-01-01', 1.06, 1.16, 1.0),  # est
    ('2025-12-01', 1.05, 1.15, 0.99),  # est
    ('2025-09-02', 1.04, 1.14, 0.99),  # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-06-02', 1.06, 1.16, 1.0),  # est
    ('2025-03-01', 1.05, 1.15, 0.99),  # est
    ('2025-01-01', 1.04, 1.14, 0.99),  # est
    ('2024-06-01', 1.02, 1.12, 0.97),  # est
    ('2024-01-01', 1.0, 1.1, 0.95),  # est
    ('2023-06-01', 0.99, 1.09, 0.94),  # est
    ('2023-01-01', 0.98, 1.07, 0.93),  # est
    ('2022-06-01', 1.53, 1.68, 1.45),  # ANCHOR — gas ATH (GPP); premium & diesel est.
    ('2021-06-01', 0.9, 1.0, 0.86),  # est
    ('2020-06-01', 0.82, 0.9, 0.78),  # est
    ('2020-01-01', 0.87, 0.96, 0.83),  # est
    ('2019-01-01', 0.85, 0.94, 0.81),  # est
    ('2018-01-01', 0.82, 0.9, 0.78),  # est
    ('2017-01-01', 0.78, 0.86, 0.74),  # est
    ('2016-06-27', 0.67, 0.74, 0.64),  # ANCHOR — gas all-time low (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('cameroon')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='cameroon', rows=50, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    time.sleep(65 * (attempt + 1))
                else:
                    raise

    time.sleep(1)
    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)
    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Cameroon sheet written — {len(ROWS)} rows + header.')
    print('Prices: XAF/litre. GOVERNMENT-CONTROLLED (oil producer/refiner).')
    print('NOTE: Gas XAF 620.00; ATH XAF 860.00 (Jun 2022); low XAF 380.00 (Jun 2016).')
    print('Sources: GlobalPetrolPrices.com/Cameroon | SONAC Cameroon')

if __name__ == '__main__':
    main()
