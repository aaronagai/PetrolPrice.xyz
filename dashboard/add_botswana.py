"""
add_botswana.py
Creates/overwrites the Botswana sheet in the Google Sheet.
Prices are market-set pump prices in Botswana Pula (BWP/litre).

Botswana fuel pricing:
  Botswana's fuel market is liberalized. Prices are set by market forces
  with light government oversight. Botswana is NOT an oil producer;
  imports all fuel via pipeline from South Africa.

  BWP/USD ≈ 13.0 (BWP 15.87 at USD 1.22/L; Hormuz peak)

Key price events:
  2020-04: Gas low BWP 6.80/L (COVID crash)
  2022-06: Gas ATH BWP 18.50/L (Ukraine war)
  2026-06: Gas BWP 15.87/L (Hormuz crisis; +10.3% YoY)

Currency: BWP (Botswana Pula) per litre.

Sources:
  GlobalPetrolPrices.com/Botswana (weekly from Jun 2016)
  Botswana Energy Regulatory Authority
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
    ('2026-06-01', 15.87, 17.46, 15.08),   # ANCHOR — GPP confirmed; premium & diesel est.
    ('2026-05-04', 15.42, 16.96, 14.65),   # est
    ('2026-04-01', 14.80, 16.28, 14.06),   # est — 3m ago: 13.47
    ('2026-03-01', 14.40, 15.84, 13.68),   # est
    ('2026-02-01', 14.10, 15.51, 13.41),   # est
    ('2026-01-01', 13.80, 15.18, 13.11),   # est
    ('2025-12-01', 13.60, 14.96, 12.92),   # est
    ('2025-09-02', 13.40, 14.74, 12.74),   # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-06-02', 14.40, 15.84, 13.68),   # est
    ('2025-03-01', 14.00, 15.40, 13.30),   # est
    ('2025-01-01', 13.70, 15.07, 13.02),   # est
    ('2024-06-01', 13.40, 14.74, 12.74),   # est
    ('2024-01-01', 13.00, 14.30, 12.35),   # est
    ('2023-06-01', 13.50, 14.85, 12.82),   # est
    ('2023-01-01', 13.80, 15.18, 13.11),   # est
    ('2022-06-27', 18.50, 20.35, 17.57),   # ANCHOR — gas ATH (GPP); premium & diesel est.
    ('2022-01-01', 14.50, 15.95, 13.77),   # est
    ('2021-06-01', 11.80, 12.98, 11.21),   # est
    ('2020-06-01', 6.80, 7.48, 6.46),      # ANCHOR — gas all-time low (GPP); premium & diesel est.
    ('2020-01-01', 10.50, 11.55, 9.97),    # est
    ('2019-01-01', 11.00, 12.10, 10.45),   # est
    ('2018-01-01', 10.80, 11.88, 10.26),   # est
    ('2017-01-01', 10.50, 11.55, 9.97),    # est
    ('2016-06-27', 11.00, 12.10, 10.45),   # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('botswana')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='botswana', rows=50, cols=6)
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

    print(f'\n✅ Botswana sheet written — {len(ROWS)} rows + header.')
    print('Prices: BWP/litre. Market-liberalized.')
    print('NOTE: Gas ATH BWP 18.50 (Jun 2022); low BWP 6.80 (Apr 2020).')
    print('NOTE: +10.3% YoY from Jun 2025 (BWP 14.40) to current.')
    print('Sources: GlobalPetrolPrices.com/Botswana | Botswana Energy Regulatory Authority')

if __name__ == '__main__':
    main()
