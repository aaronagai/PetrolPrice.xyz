"""
add_ghana.py
Creates/overwrites the Ghana sheet in the Google Sheet.
Prices are national average pump prices in Ghanaian Cedi (GHS/litre).

Ghana fuel pricing:
  Ghana's fuel market is liberalized. Prices are set by market forces
  with oversight by PRMA (Petroleum Regulatory Authority). Ghana is
  an emerging oil producer (Jubilee field; TEN field).

  GHS/USD ≈ 11.7 (GHS 15.63 at USD 1.33/L).

Key price events:
  2016-08: Gas low GHS 3.48/L (oil crash)
  2022-11: Gas ATH GHS 18.85/L (Ukraine war + cedi crisis)
  2026-06-01: Gas GHS 15.63/L (Hormuz; +9% YoY from Jun 2025)

Currency: GHS (Ghanaian Cedi) per litre.

Sources:
  GlobalPetrolPrices.com/Ghana (weekly from Jun 2016)
  PRMA — Petroleum Regulatory Authority Ghana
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
    ('2026-06-01', 15.63, 17.19, 14.85),  # ANCHOR — GPP confirmed; premium & diesel est.
    ('2026-05-04', 15.77, 17.35, 14.98),  # est
    ('2026-04-01', 15.50, 17.05, 14.73),  # est
    ('2026-03-01', 15.00, 16.50, 14.25),  # est — 3m ago: 13.50; building to current
    ('2026-02-01', 14.50, 15.95, 13.77),  # est
    ('2026-01-01', 14.20, 15.62, 13.49),  # est
    ('2025-12-01', 13.90, 15.29, 13.21),  # est
    ('2025-09-01', 13.70, 15.07, 13.02),  # est
    ('2025-06-02', 14.34, 15.77, 13.62),  # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-03-01', 14.00, 15.40, 13.30),  # est
    ('2025-01-01', 13.80, 15.18, 13.11),  # est
    ('2024-06-01', 13.50, 14.85, 12.82),  # est
    ('2024-01-01', 13.00, 14.30, 12.35),  # est
    ('2023-06-01', 13.50, 14.85, 12.82),  # est
    ('2023-01-01', 14.50, 15.95, 13.77),  # est
    ('2022-11-01', 18.85, 20.73, 17.91),  # ANCHOR — gas ATH (GPP); premium & diesel est.
    ('2022-06-01', 17.00, 18.70, 16.15),  # est
    ('2021-06-01', 12.00, 13.20, 11.40),  # est
    ('2020-06-01', 7.50, 8.25, 7.12),     # est — COVID
    ('2020-01-01', 9.50, 10.45, 9.02),    # est
    ('2019-01-01', 9.80, 10.78, 9.31),    # est
    ('2018-01-01', 9.00, 9.90, 8.55),     # est
    ('2017-01-01', 8.50, 9.35, 8.07),     # est
    ('2016-08-01', 3.48, 3.83, 3.31),     # ANCHOR — gas all-time low (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('ghana')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='ghana', rows=50, cols=6)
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

    print(f'\n✅ Ghana sheet written — {len(ROWS)} rows + header.')
    print('Prices: GHS/litre. Market-liberalized (PRMA monitored).')
    print('NOTE: Gas ATH GHS 18.85 (Nov 2022); low GHS 3.48 (Aug 2016).')
    print('NOTE: +9% YoY from Jun 2025 (GHS 14.34) to current.')
    print('NOTE: Ghana = emerging oil producer (Jubilee field).')
    print('Sources: GlobalPetrolPrices.com/Ghana (weekly) | PRMA Ghana')

if __name__ == '__main__':
    main()
