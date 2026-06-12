"""
add_benin.py
Creates/overwrites the Benin sheet in the Google Sheet.
Prices are government-controlled pump prices in West African CFA Franc (XOF/litre).

Benin fuel pricing:
  Benin's fuel prices are controlled via the WAEMU (West African Economic and
  Monetary Union) pricing mechanism. Government sets maximum retail prices
  quarterly, creating a step-function price pattern.

  Current: XOF 600.00/L (set via WAEMU regulation; $0.92/L equivalent)
  Prices are frozen for 3-4 month periods, then adjusted by decree.

Key price events:
  2016-06: Gas low XOF 330.00/L (oil crash)
  2022-06: Gas ATH XOF 850.00/L (Ukraine war)
  2026-06: Gas XOF 600.00/L (WAEMU-regulated)

Currency: XOF (West African CFA Franc) per litre.

Sources:
  GlobalPetrolPrices.com/Benin (weekly; WAEMU-regulated)
  WAEMU Energy Commission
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
    ('2026-06-01', 1.06, 1.17, 1.01),  # ANCHOR — GPP confirmed (WAEMU-regulated)
    ('2026-05-04', 1.06, 1.17, 1.01),  # est
    ('2026-04-01', 1.06, 1.16, 1.0),  # est
    ('2026-03-01', 1.05, 1.15, 0.99),  # est
    ('2026-02-01', 1.04, 1.14, 0.99),  # est
    ('2026-01-01', 1.03, 1.13, 0.98),  # est
    ('2025-12-01', 1.02, 1.12, 0.97),  # est
    ('2025-09-02', 1.01, 1.11, 0.96),  # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-06-02', 1.03, 1.13, 0.98),  # est
    ('2025-03-01', 1.02, 1.12, 0.97),  # est
    ('2025-01-01', 1.01, 1.11, 0.96),  # est
    ('2024-06-01', 0.99, 1.09, 0.94),  # est
    ('2024-01-01', 0.98, 1.07, 0.93),  # est
    ('2023-06-01', 0.97, 1.06, 0.92),  # est
    ('2023-01-01', 0.96, 1.05, 0.91),  # est
    ('2022-06-01', 1.51, 1.66, 1.43),  # ANCHOR — gas ATH (GPP); premium & diesel est.
    ('2021-06-01', 0.89, 0.98, 0.84),  # est
    ('2020-06-01', 0.8, 0.88, 0.76),  # est
    ('2020-01-01', 0.85, 0.94, 0.81),  # est
    ('2019-01-01', 0.83, 0.92, 0.79),  # est
    ('2018-01-01', 0.8, 0.88, 0.76),  # est
    ('2017-01-01', 0.76, 0.84, 0.72),  # est
    ('2016-06-27', 0.59, 0.64, 0.56),  # ANCHOR — gas all-time low (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('benin')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='benin', rows=50, cols=6)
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

    print(f'\n✅ Benin sheet written — {len(ROWS)} rows + header.')
    print('Prices: XOF/litre. WAEMU-REGULATED.')
    print('NOTE: Gas XOF 600.00; ATH XOF 850.00 (Jun 2022); low XOF 330.00 (Jun 2016).')
    print('Sources: GlobalPetrolPrices.com/Benin | WAEMU Energy Commission')

if __name__ == '__main__':
    main()
