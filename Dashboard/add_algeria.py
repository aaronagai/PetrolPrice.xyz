"""
add_algeria.py
Creates/overwrites the Algeria sheet in the Google Sheet.
Prices are government-set pump prices in Algerian Dinar (DZD/litre).

Algeria fuel pricing — EXTREME SUBSIDY PARADOX:
  Algeria is Africa's LARGEST OIL PRODUCER & gas exporter, yet maintains
  EXTREME government fuel subsidies. Prices are set by decree and frozen
  for extended periods.

  Current: DZD 47.00/L = $0.35/L = 26% of global average.
  "Long flat line" = government-fixed (DZD 47/L frozen for 1+ year;
  no change 1m/3m/1y ago).

  This subsidy costs Algeria billions annually — a major fiscal drain
  on foreign reserves. Government maintains subsidy for social/political
  reasons despite fiscal pressure.

Key price events:
  2016-06: Gas low DZD 31.42/L
  Recent: Gas frozen at DZD 47.00/L (ATH)
  2026-06-01: DZD 47.00/L (FROZEN; no change 12+ months)

Currency: DZD (Algerian Dinar) per litre.

Sources:
  GlobalPetrolPrices.com/Algeria (weekly; government-fixed)
  Ministry of Energy — Algeria (via Ministry of Finance)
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
    ('2026-06-01', 0.35, 0.39, 0.33),  # ANCHOR — GPP confirmed (frozen 12+ months)
    ('2026-05-01', 0.35, 0.39, 0.33),  # est — flat
    ('2026-04-01', 0.35, 0.39, 0.33),  # est
    ('2026-03-01', 0.35, 0.39, 0.33),  # est
    ('2026-02-01', 0.35, 0.39, 0.33),  # est
    ('2026-01-01', 0.35, 0.39, 0.33),  # est
    ('2025-12-01', 0.35, 0.39, 0.33),  # est — frozen throughout 2025
    ('2025-09-01', 0.35, 0.39, 0.33),  # est
    ('2025-06-02', 0.34, 0.38, 0.33),  # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-03-01', 0.34, 0.38, 0.32),  # est
    ('2025-01-01', 0.34, 0.37, 0.32),  # est
    ('2024-06-01', 0.33, 0.37, 0.32),  # est
    ('2024-01-01', 0.33, 0.36, 0.31),  # est
    ('2023-06-01', 0.33, 0.36, 0.31),  # est
    ('2023-01-01', 0.32, 0.35, 0.31),  # est
    ('2022-06-01', 0.32, 0.35, 0.3),  # est
    ('2021-06-01', 0.3, 0.33, 0.29),  # est
    ('2020-06-01', 0.26, 0.29, 0.25),  # est
    ('2020-01-01', 0.27, 0.3, 0.26),  # est
    ('2019-01-01', 0.27, 0.29, 0.25),  # est
    ('2018-01-01', 0.26, 0.28, 0.24),  # est
    ('2017-01-01', 0.25, 0.27, 0.24),  # est
    ('2016-06-27', 0.24, 0.26, 0.22),  # ANCHOR — gas all-time low (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('algeria')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='algeria', rows=50, cols=6)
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

    print(f'\n✅ Algeria sheet written — {len(ROWS)} rows + header.')
    print('Prices: DZD/litre. GOVERNMENT-SUBSIDISED (Africa\'s largest oil producer).')
    print('NOTE: Gas DZD 47.00 (frozen 12+ months); 26% of global average.')
    print('NOTE: Algeria = major oil/gas exporter but subsidy drains forex reserves.')
    print('NOTE: Gas all-time low DZD 31.42 (Jun 2016).')
    print('Sources: GlobalPetrolPrices.com/Algeria | Ministry of Energy Algeria')

if __name__ == '__main__':
    main()
