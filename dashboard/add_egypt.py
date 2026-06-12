"""
add_egypt.py
Creates/overwrites the Egypt sheet in the Google Sheet.
Prices are government-set pump prices in Egyptian Pound (EGP/litre).

Egypt fuel pricing — SUBSIDY PARADOX:
  Egypt is NORTH AFRICA's LARGEST OIL PRODUCER yet maintains EXTREME
  government fuel subsidies. Prices are set by decree and frozen for
  extended periods.

  Current: EGP 24.00/L = $0.46/L = 32% of global average.
  Prices FROZEN for 1+ year (no change 1m/3m/1y ago = all EGP 24.00).

  This subsidy costs Egypt billions annually — a major fiscal burden
  draining foreign reserves. Government repeats subsidy removal threats
  but keeps delaying due to social/political pressure.

Key price events:
  2016-06: Gas low EGP 6.25/L (subsidy era pre-crisis)
  2022+: Government raised price to EGP 24.00 (prior ATH era)
  2026-06: Gas EGP 24.00/L (FROZEN; no change for 1+ year)

Currency: EGP (Egyptian Pound) per litre.

Sources:
  GlobalPetrolPrices.com/Egypt (monthly; government-fixed)
  Ministry of Petroleum — Egypt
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
    ('2026-06-01', 24.00, 26.00, 22.80),  # ANCHOR — GPP confirmed (frozen 1+ year)
    ('2026-05-01', 24.00, 26.00, 22.80),  # est — flat
    ('2026-04-01', 24.00, 26.00, 22.80),  # est
    ('2026-03-01', 24.00, 26.00, 22.80),  # est
    ('2026-02-01', 24.00, 26.00, 22.80),  # est
    ('2026-01-01', 24.00, 26.00, 22.80),  # est
    ('2025-12-01', 24.00, 26.00, 22.80),  # est — frozen throughout 2025
    ('2025-09-01', 24.00, 26.00, 22.80),  # est
    ('2025-06-02', 19.00, 21.00, 18.05),  # ANCHOR (1y ago GPP gas); premium & diesel est.
    ('2025-03-01', 19.00, 21.00, 18.05),  # est
    ('2025-01-01', 19.00, 21.00, 18.05),  # est
    ('2024-06-01', 19.00, 21.00, 18.05),  # est
    ('2024-01-01', 19.00, 21.00, 18.05),  # est
    ('2023-06-01', 19.00, 21.00, 18.05),  # est
    ('2023-01-01', 16.00, 18.00, 15.20),  # est
    ('2022-06-01', 15.00, 17.00, 14.25),  # est — price increase
    ('2021-06-01', 14.00, 16.00, 13.30),  # est
    ('2020-06-01', 12.50, 14.50, 11.88),  # est
    ('2020-01-01', 13.00, 15.00, 12.35),  # est
    ('2019-01-01', 12.00, 14.00, 11.40),  # est
    ('2018-01-01', 11.00, 13.00, 10.45),  # est
    ('2017-01-01', 9.00, 11.00, 8.55),    # est
    ('2016-06-27', 6.25, 8.25, 5.94),     # ANCHOR — gas all-time low (GPP); premium & diesel est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('egypt')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='egypt', rows=50, cols=6)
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

    print(f'\n✅ Egypt sheet written — {len(ROWS)} rows + header.')
    print('Prices: EGP/litre. GOVERNMENT-SUBSIDISED (oil producer with massive subsidy).')
    print('NOTE: Gas EGP 24.00 (frozen 1+ year, no change); 32% of global average.')
    print('NOTE: Egypt is major oil producer but subsidy drains foreign reserves.')
    print('Sources: GlobalPetrolPrices.com/Egypt | Ministry of Petroleum Egypt')

if __name__ == '__main__':
    main()
