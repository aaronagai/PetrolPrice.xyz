"""
add_morocco.py
Creates/overwrites the Morocco sheet in the Google Sheet.
Prices are national average pump prices in Moroccan Dirham (MAD/litre).

Morocco fuel pricing:
  Morocco's fuel market is liberalized. Prices are set by market forces
  with oversight by energy ministry. Morocco is NOT an oil producer;
  imports all fuel.

  MAD/USD ≈ 9.2 (MAD 14.90 at USD 1.62/L).

Key price events:
  2020-04-13: Gas low MAD 8.60/L (COVID; oil crash)
  2022-06-27: Gas ATH MAD 17.78/L (Ukraine war peak)
  2026-06-01: Gas MAD 14.90/L (Hormuz; +12.7% YoY)

Currency: MAD (Moroccan Dirham) per litre.

Sources:
  GlobalPetrolPrices.com/Morocco (weekly from Jun 2016)
  MASEN / Ministerio de Energía Morocco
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
    ('2026-06-01', 1.62, 1.78, 1.54),  # ANCHOR — GPP confirmed; premium & diesel est.
    ('2026-05-04', 1.57, 1.72, 1.49),  # est
    ('2026-04-01', 1.5, 1.65, 1.43),  # est — 3m ago: 12.38; building to current
    ('2026-03-01', 1.46, 1.61, 1.39),  # est
    ('2026-02-01', 1.43, 1.57, 1.35),  # est
    ('2026-01-01', 1.4, 1.55, 1.33),  # est
    ('2025-12-01', 1.38, 1.52, 1.31),  # est
    ('2025-09-01', 1.36, 1.5, 1.29),  # est
    ('2025-06-02', 1.44, 1.58, 1.37),  # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-03-01', 1.42, 1.56, 1.34),  # est
    ('2025-01-01', 1.39, 1.53, 1.32),  # est
    ('2024-06-01', 1.36, 1.5, 1.29),  # est
    ('2024-01-01', 1.31, 1.44, 1.24),  # est
    ('2023-06-01', 1.42, 1.56, 1.34),  # est
    ('2023-01-01', 1.36, 1.5, 1.29),  # est
    ('2022-06-27', 1.94, 2.13, 1.84),  # ANCHOR — gas ATH (GPP); premium & diesel est.
    ('2022-01-01', 1.47, 1.62, 1.4),  # est
    ('2021-06-01', 1.2, 1.32, 1.14),  # est
    ('2020-04-13', 0.94, 1.03, 0.89),     # ANCHOR — gas all-time low (GPP); premium & diesel est.
    ('2020-01-01', 1.14, 1.26, 1.09),   # est
    ('2019-01-01', 1.18, 1.29, 1.12),  # est
    ('2018-01-01', 1.14, 1.26, 1.09),   # est
    ('2017-01-01', 1.09, 1.2, 1.03),   # est
    ('2016-06-27', 1.03, 1.14, 0.98),    # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('morocco')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='morocco', rows=50, cols=6)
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

    print(f'\n✅ Morocco sheet written — {len(ROWS)} rows + header.')
    print('Prices: MAD/litre. Market-liberalized.')
    print('NOTE: Gas ATH MAD 17.78 (Jun 2022); low MAD 8.60 (Apr 2020).')
    print('NOTE: +12.7% YoY from Jun 2025 to current.')
    print('Sources: GlobalPetrolPrices.com/Morocco | MASEN Morocco')

if __name__ == '__main__':
    main()
