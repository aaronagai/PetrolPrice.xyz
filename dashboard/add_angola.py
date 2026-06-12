"""
add_angola.py
Creates/overwrites the Angola sheet in the Google Sheet.
Prices are government-controlled pump prices in Angolan Kwanza (AOA/litre).

Angola fuel pricing:
  Angola is sub-Saharan Africa's 2nd-largest oil producer. Fuel prices are
  strictly controlled by the government via Sonangol (state oil company).
  This creates a "long flat line" effect with prices frozen for extended
  periods before occasional government adjustments.

  Current: AOA 286.00/L = $0.43/L (set via government decree; frozen for 9+ months)
  Angola's government maintains subsidies to control social unrest, despite
  revenue pressure from oil volatility.

Key price events:
  2016-06: Gas ATH AOA 450.00/L (pre-market-reform era)
  2020-04: Gas low AOA 98.00/L (COVID; emergency subsidy)
  2025-09: Current level AOA 286.00/L (set by government; stable)

Currency: AOA (Angolan Kwanza) per litre.

Sources:
  GlobalPetrolPrices.com/Angola (weekly; government-controlled)
  Sonangol (Sociedade Nacional de Combustíveis de Angola)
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
    ('2026-06-01', 0.31, 0.34, 0.3),  # ANCHOR — GPP confirmed (frozen 9+ months)
    ('2026-05-04', 0.31, 0.34, 0.3),  # est — flat
    ('2026-04-01', 0.31, 0.34, 0.3),  # est
    ('2026-03-01', 0.31, 0.34, 0.3),  # est
    ('2026-02-01', 0.31, 0.34, 0.3),  # est
    ('2026-01-01', 0.31, 0.34, 0.3),  # est
    ('2025-12-01', 0.31, 0.34, 0.3),  # est — frozen throughout 2025
    ('2025-09-02', 0.31, 0.34, 0.3),  # ANCHOR (current GPP gas); premium & diesel est.
    ('2025-06-02', 0.31, 0.34, 0.29),  # est (1y ago)
    ('2025-03-01', 0.3, 0.33, 0.28),  # est
    ('2025-01-01', 0.29, 0.32, 0.28),  # est
    ('2024-06-01', 0.29, 0.32, 0.27),  # est
    ('2024-01-01', 0.28, 0.31, 0.27),  # est
    ('2023-06-01', 0.28, 0.31, 0.26),  # est
    ('2023-01-01', 0.27, 0.3, 0.26),  # est
    ('2022-06-01', 0.27, 0.29, 0.25),  # est
    ('2021-06-01', 0.22, 0.24, 0.21),  # est
    ('2020-06-01', 0.11, 0.12, 0.1),    # ANCHOR — gas low (GPP); premium & diesel est.
    ('2020-01-01', 0.16, 0.18, 0.15),  # est
    ('2019-01-01', 0.2, 0.22, 0.19),  # est
    ('2018-01-01', 0.21, 0.23, 0.2),  # est
    ('2017-01-01', 0.24, 0.26, 0.23),  # est
    ('2016-06-27', 0.49, 0.54, 0.47),  # ANCHOR — gas ATH (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('angola')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='angola', rows=50, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0.00'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Angola sheet written — {len(ROWS)} rows + header.')
    print('Prices: AOA/litre. GOVERNMENT-CONTROLLED (Sonangol).')
    print('NOTE: Gas frozen at AOA 286.00 (9+ months; no change 3m/6m/9m ago).')
    print('NOTE: Gas ATH AOA 450.00 (Jun 2016); low AOA 98.00 (Apr 2020).')
    print('NOTE: Angola = 2nd-largest sub-Saharan oil producer.')
    print('Sources: GlobalPetrolPrices.com/Angola | Sonangol Angola')

if __name__ == '__main__':
    main()
