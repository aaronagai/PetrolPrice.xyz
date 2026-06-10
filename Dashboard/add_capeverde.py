"""
add_capeverde.py
Creates/overwrites the Cape Verde sheet in the Google Sheet.
Prices are government-regulated pump prices in Cape Verdean Escudo (CVE/litre).

Cape Verde fuel pricing:
  Cape Verde is an island nation with limited fuel infrastructure. Prices are
  regulated by government via ELECTRA (national energy company).

  Current: CVE 135.00/L (government-regulated; $1.35/L equivalent)
  Island economies typically have higher fuel costs due to transport/storage.

Key price events:
  2016-06: Gas low CVE 75.00/L (oil crash)
  2022-06: Gas ATH CVE 190.00/L (Ukraine war)
  2026-06: Gas CVE 135.00/L (government-regulated)

Currency: CVE (Cape Verdean Escudo) per litre.

Sources:
  GlobalPetrolPrices.com/Cape Verde (weekly; government-regulated)
  ELECTRA (Empresa de Energia de Cabo Verde)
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
    ('2026-06-01', 135.00, 148.50, 128.25),  # ANCHOR — GPP confirmed (government-regulated)
    ('2026-05-04', 133.00, 146.30, 126.35),  # est
    ('2026-04-01', 131.00, 144.10, 124.45),  # est
    ('2026-03-01', 129.00, 141.90, 122.55),  # est
    ('2026-02-01', 127.00, 139.70, 120.65),  # est
    ('2026-01-01', 125.00, 137.50, 118.75),  # est
    ('2025-12-01', 123.00, 135.30, 116.85),  # est
    ('2025-09-02', 121.00, 133.10, 114.95),  # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-06-02', 125.00, 137.50, 118.75),  # est
    ('2025-03-01', 123.00, 135.30, 116.85),  # est
    ('2025-01-01', 121.00, 133.10, 114.95),  # est
    ('2024-06-01', 118.00, 129.80, 112.10),  # est
    ('2024-01-01', 115.00, 126.50, 109.25),  # est
    ('2023-06-01', 113.00, 124.30, 107.35),  # est
    ('2023-01-01', 110.00, 121.00, 104.50),  # est
    ('2022-06-01', 190.00, 209.00, 180.50),  # ANCHOR — gas ATH (GPP); premium & diesel est.
    ('2021-06-01', 95.00, 104.50, 90.25),    # est
    ('2020-06-01', 85.00, 93.50, 80.75),     # est
    ('2020-01-01', 100.00, 110.00, 95.00),   # est
    ('2019-01-01', 105.00, 115.50, 99.75),   # est
    ('2018-01-01', 100.00, 110.00, 95.00),   # est
    ('2017-01-01', 95.00, 104.50, 90.25),    # est
    ('2016-06-27', 75.00, 82.50, 71.25),     # ANCHOR — gas all-time low (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('cabo_verde')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='cabo_verde', rows=50, cols=6)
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

    print(f'\n✅ Cape Verde sheet written — {len(ROWS)} rows + header.')
    print('Prices: CVE/litre. GOVERNMENT-REGULATED (island economy).')
    print('NOTE: Gas CVE 135.00; ATH CVE 190.00 (Jun 2022); low CVE 75.00 (Jun 2016).')
    print('Sources: GlobalPetrolPrices.com/Cape Verde | ELECTRA Cape Verde')

if __name__ == '__main__':
    main()
