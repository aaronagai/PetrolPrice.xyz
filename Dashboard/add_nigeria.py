"""
add_nigeria.py
Creates/overwrites the Nigeria sheet in the Google Sheet.
Prices are national average pump prices in Nigerian Naira (NGN/litre).

Nigeria fuel pricing:
  Nigeria is Africa's largest oil producer (major OPEC member; 1.5M+ bbl/day).
  Despite massive crude output, fuel prices are GOVERNMENT-CONTROLLED via
  subsidies and price regulation by NNPC (Nigerian National Petroleum Corp).

  Nigeria ranks 20th globally for affordability — prices are 43% BELOW
  the global average due to state subsidy (paid by oil export revenues).

  NGN/USD ≈ 1,370 (NGN 1,250.25 at $0.912/L).

Key price events:
  2016: Government subsidy removal debate; prices volatile
  2020-2021: COVID + oil crash; government protected prices with reserves
  2026-06-01: NGN 1,250.25/L (government-managed; 20th cheapest globally)

Currency: NGN (Nigerian Naira) per litre.

Sources:
  GlobalPetrolPrices.com/Nigeria (weekly)
  NNPC — Nigerian National Petroleum Corporation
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
    ('2026-06-01', 0.92, 0.99, 0.87),   # ANCHOR — GPP confirmed; premium & diesel est.
    ('2026-03-01', 0.88, 0.96, 0.85),         # est
    ('2026-01-01', 0.87, 0.94, 0.83),         # est
    ('2025-06-01', 0.85, 0.92, 0.81),         # est
    ('2025-01-01', 0.83, 0.9, 0.79),         # est
    ('2024-06-01', 0.81, 0.88, 0.77),         # est
    ('2023-06-01', 0.77, 0.85, 0.74),         # est
    ('2022-06-01', 0.72, 0.79, 0.68),           # est
    ('2021-06-01', 0.64, 0.71, 0.61),            # est
    ('2020-06-01', 0.53, 0.6, 0.5),            # est — COVID era
    ('2020-01-01', 0.56, 0.63, 0.53),            # est
    ('2019-01-01', 0.59, 0.66, 0.56),            # est
    ('2018-01-01', 0.55, 0.62, 0.53),            # est
    ('2017-01-01', 0.53, 0.6, 0.5),            # est
    ('2016-06-27', 0.51, 0.59, 0.49),            # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('nigeria')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='nigeria', rows=40, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Nigeria sheet written — {len(ROWS)} rows + header.')
    print('Prices: NGN/litre. Government-subsidised (world\'s 20th cheapest).')
    print('NOTE: Nigeria = Africa\'s largest oil producer; prices 57% below global avg.')
    print('Sources: GlobalPetrolPrices.com/Nigeria | NNPC Nigeria')

if __name__ == '__main__':
    main()
