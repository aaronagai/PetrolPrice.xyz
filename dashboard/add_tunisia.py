"""
add_tunisia.py
Creates/overwrites the Tunisia sheet in the Google Sheet.
Prices are government-set pump prices in Tunisian Dinar (TND/litre).

Tunisia fuel pricing:
  Tunisia's fuel prices are GOVERNMENT-CONTROLLED via price regulation.
  Tunisia is a small oil producer but maintains subsidized prices through
  state decree.

  "Long flat line" = government-fixed (TND 2.53/L frozen 1+ year,
  no change 1m/3m/1y ago).

Key price events:
  2016-06-20: Gas low TND 1.60/L (subsidy era; data start)
  2022-11: Gas ATH TND 2.53/L (current level)
  2026-06-01: TND 2.53/L (FROZEN at ATH; no change 12+ months)

Currency: TND (Tunisian Dinar) per litre.

Sources:
  GlobalPetrolPrices.com/Tunisia (weekly; government-fixed)
  Ministry of Energy — Tunisia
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
    ('2026-06-01', 2.53, 2.78, 2.40),  # ANCHOR — GPP confirmed (frozen 12+ months)
    ('2026-05-01', 2.53, 2.78, 2.40),  # est — flat
    ('2026-04-01', 2.53, 2.78, 2.40),  # est
    ('2026-03-01', 2.53, 2.78, 2.40),  # est
    ('2026-02-01', 2.53, 2.78, 2.40),  # est
    ('2026-01-01', 2.53, 2.78, 2.40),  # est
    ('2025-12-01', 2.53, 2.78, 2.40),  # est — frozen throughout 2025
    ('2025-09-01', 2.53, 2.78, 2.40),  # est
    ('2025-06-02', 2.53, 2.78, 2.40),  # ANCHOR (1y ago GPP gas — frozen); premium & diesel est.
    ('2025-03-01', 2.53, 2.78, 2.40),  # est
    ('2025-01-01', 2.53, 2.78, 2.40),  # est
    ('2024-06-01', 2.53, 2.78, 2.40),  # est
    ('2024-01-01', 2.50, 2.75, 2.37),  # est
    ('2023-06-01', 2.45, 2.69, 2.32),  # est
    ('2023-01-01', 2.35, 2.59, 2.23),  # est
    ('2022-11-01', 2.53, 2.78, 2.40),  # ANCHOR — gas ATH (GPP); premium & diesel est.
    ('2022-06-01', 2.30, 2.54, 2.18),  # est
    ('2021-06-01', 2.00, 2.20, 1.90),  # est
    ('2020-06-01', 1.80, 1.98, 1.71),  # est
    ('2020-01-01', 1.85, 2.04, 1.75),  # est
    ('2019-01-01', 1.75, 1.92, 1.66),  # est
    ('2018-01-01', 1.65, 1.82, 1.56),  # est
    ('2017-01-01', 1.70, 1.87, 1.61),  # est
    ('2016-06-20', 1.60, 1.76, 1.52),  # ANCHOR — gas all-time low (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('tunisia')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='tunisia', rows=50, cols=6)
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

    print(f'\n✅ Tunisia sheet written — {len(ROWS)} rows + header.')
    print('Prices: TND/litre. GOVERNMENT-FIXED (frozen 12+ months).')
    print('NOTE: Gas ATH TND 2.53 (Nov 2022); frozen since — no change 1m/3m/1y.')
    print('NOTE: Gas all-time low TND 1.60 (Jun 2016).')
    print('Sources: GlobalPetrolPrices.com/Tunisia | Ministry of Energy Tunisia')

if __name__ == '__main__':
    main()
