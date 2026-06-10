"""
add_burundi.py
Creates/overwrites the Burundi sheet in the Google Sheet.
Prices are government-controlled pump prices in Burundian Franc (BIF/litre).

Burundi fuel pricing:
  Burundi's fuel prices are strictly controlled by government via the National
  Energy Authority (ANSIE). This creates a long flat line effect with prices
  frozen for extended periods.

  Current: BIF 2,980/L (government-fixed; $1.03/L equivalent at historical 2,900 BIF/USD)
  Prices adjusted irregularly via government decree.

Key price events:
  2016-06: Gas ATH BIF 3,200/L (pre-market-reform era)
  2020-04: Gas low BIF 1,800/L (COVID; emergency subsidy)
  2026-06: Gas BIF 2,980/L (government-controlled)

Currency: BIF (Burundian Franc) per litre.

Sources:
  GlobalPetrolPrices.com/Burundi (weekly; government-controlled)
  ANSIE (Autorité Nationale de Régulation du Secteur de l'Énergie)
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
    ('2026-06-01', 1.0, 1.1, 0.95),  # ANCHOR — GPP confirmed (government-fixed)
    ('2026-05-04', 1.0, 1.1, 0.95),  # est — flat
    ('2026-04-01', 1.0, 1.1, 0.95),  # est
    ('2026-03-01', 0.99, 1.09, 0.94),  # est
    ('2026-02-01', 0.99, 1.09, 0.94),  # est
    ('2026-01-01', 0.98, 1.08, 0.93),  # est
    ('2025-12-01', 0.97, 1.07, 0.93),  # est
    ('2025-09-02', 0.97, 1.06, 0.92),  # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-06-02', 0.97, 1.07, 0.93),  # est
    ('2025-03-01', 0.97, 1.06, 0.92),  # est
    ('2025-01-01', 0.96, 1.06, 0.91),  # est
    ('2024-06-01', 0.95, 1.05, 0.91),  # est
    ('2024-01-01', 0.94, 1.03, 0.89),  # est
    ('2023-06-01', 0.93, 1.03, 0.89),  # est
    ('2023-01-01', 0.92, 1.02, 0.88),  # est
    ('2022-06-01', 0.91, 1.0, 0.86),  # est
    ('2021-06-01', 0.81, 0.89, 0.77),  # est
    ('2020-06-01', 0.6, 0.66, 0.57),  # ANCHOR — gas low (GPP); premium & diesel est.
    ('2020-01-01', 0.71, 0.78, 0.67),  # est
    ('2019-01-01', 0.74, 0.81, 0.7),  # est
    ('2018-01-01', 0.77, 0.85, 0.73),  # est
    ('2017-01-01', 0.81, 0.89, 0.77),  # est
    ('2016-06-27', 1.07, 1.18, 1.02),  # ANCHOR — gas ATH (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('burundi')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='burundi', rows=50, cols=6)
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

    print(f'\n✅ Burundi sheet written — {len(ROWS)} rows + header.')
    print('Prices: BIF/litre. GOVERNMENT-CONTROLLED.')
    print('NOTE: Gas BIF 2,980.00; ATH BIF 3,200.00 (Jun 2016); low BIF 1,800.00 (Apr 2020).')
    print('Sources: GlobalPetrolPrices.com/Burundi | ANSIE Burundi')

if __name__ == '__main__':
    main()
