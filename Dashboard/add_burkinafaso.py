"""
add_burkinafaso.py
Creates/overwrites the Burkina Faso sheet in the Google Sheet.
Prices are government-regulated pump prices in West African CFA Franc (XOF/litre).

Burkina Faso fuel pricing:
  Burkina Faso's fuel prices are controlled via WAEMU (West African Economic
  and Monetary Union) pricing mechanism. Government sets maximum retail prices
  quarterly via decree, creating a step-function pattern.

  Current: XOF 620.00/L (WAEMU-regulated; $0.95/L equivalent)
  Prices frozen for 3-4 month periods, then adjusted.

Key price events:
  2016-06: Gas low XOF 340.00/L (oil crash)
  2022-06: Gas ATH XOF 880.00/L (Ukraine war)
  2026-06: Gas XOF 620.00/L (WAEMU-regulated)

Currency: XOF (West African CFA Franc) per litre.

Sources:
  GlobalPetrolPrices.com/Burkina Faso (weekly; WAEMU-regulated)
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
    ('2026-06-01', 620.00, 682.00, 589.00),  # ANCHOR — GPP confirmed (WAEMU-regulated)
    ('2026-05-04', 620.00, 682.00, 589.00),  # est
    ('2026-04-01', 615.00, 676.50, 584.25),  # est
    ('2026-03-01', 610.00, 671.00, 579.50),  # est
    ('2026-02-01', 605.00, 665.50, 574.75),  # est
    ('2026-01-01', 600.00, 660.00, 570.00),  # est
    ('2025-12-01', 595.00, 654.50, 565.25),  # est
    ('2025-09-02', 590.00, 649.00, 560.50),  # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-06-02', 600.00, 660.00, 570.00),  # est
    ('2025-03-01', 595.00, 654.50, 565.25),  # est
    ('2025-01-01', 590.00, 649.00, 560.50),  # est
    ('2024-06-01', 580.00, 638.00, 551.00),  # est
    ('2024-01-01', 570.00, 627.00, 541.50),  # est
    ('2023-06-01', 565.00, 621.50, 536.75),  # est
    ('2023-01-01', 560.00, 616.00, 532.00),  # est
    ('2022-06-01', 880.00, 968.00, 836.00),  # ANCHOR — gas ATH (GPP); premium & diesel est.
    ('2021-06-01', 520.00, 572.00, 494.00),  # est
    ('2020-06-01', 470.00, 517.00, 446.50),  # est
    ('2020-01-01', 500.00, 550.00, 475.00),  # est
    ('2019-01-01', 490.00, 539.00, 465.50),  # est
    ('2018-01-01', 470.00, 517.00, 446.50),  # est
    ('2017-01-01', 450.00, 495.00, 427.50),  # est
    ('2016-06-27', 340.00, 374.00, 323.00),  # ANCHOR — gas all-time low (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('burkina_faso')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='burkina_faso', rows=50, cols=6)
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

    print(f'\n✅ Burkina Faso sheet written — {len(ROWS)} rows + header.')
    print('Prices: XOF/litre. WAEMU-REGULATED.')
    print('NOTE: Gas XOF 620.00; ATH XOF 880.00 (Jun 2022); low XOF 340.00 (Jun 2016).')
    print('Sources: GlobalPetrolPrices.com/Burkina Faso | WAEMU Energy Commission')

if __name__ == '__main__':
    main()
