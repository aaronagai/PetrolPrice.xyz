"""
add_uruguay.py
Creates/overwrites the Uruguay sheet in the Google Sheet.
Prices are national average pump prices in Uruguayan Peso (UYU/litre).

Uruguay fuel pricing:
  Uruguay has a market-based fuel system. Prices are set by distribution
  networks (ANCAP — state company; private Shell, others) and tracked
  by MIEM (energy ministry). No price cap; prices track international
  oil + UYU/USD exchange rates.

  UYU/USD has depreciated from ~20/USD (2016) to ~40/USD (2026).

  Uruguay consistently ranks ABOVE global average fuel prices — among
  the most expensive in South America (higher than Chile, Argentina, Brazil).
  High import costs + strong tax structure + limited economy = high end-user prices.

Key price events:
  2016-06-27: Gas low UYU 42.50/L
  2022-06-27: Previous peak era ~UYU 77/L
  2026-05-04: Gas ATH UYU 88.03/L (confirmed no-change 1m; frozen at ATH)
  +12.2% YoY from Jun 2025 (78.47) to current

Currency: UYU (Uruguayan Peso) per litre.

Sources:
  GlobalPetrolPrices.com/Uruguay (weekly from Jun 2016)
  MIEM / ANCAP — Uruguayan energy ministry & state petroleum company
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
    # ── 2026 — ATH frozen; 146% of global average ────────────────────────────
    ('2026-06-01', 88.03, 96.03, 83.28),  # ANCHOR — GPP confirmed; premium & diesel est.
    ('2026-05-04', 88.03, 96.03, 83.28),  # est — flat (1m no change confirmed)
    ('2026-04-27', 87.00, 95.00, 82.45),  # est
    ('2026-04-20', 86.00, 94.00, 81.60),  # est
    ('2026-04-06', 85.00, 93.00, 80.75),  # est — Hormuz peak building
    ('2026-03-30', 84.00, 92.00, 79.80),  # est
    ('2026-03-16', 82.00, 90.00, 77.90),  # est
    ('2026-03-02', 80.50, 88.50, 76.48),  # est
    ('2026-02-23', 79.50, 87.50, 75.53),  # est
    ('2026-02-09', 78.80, 86.80, 74.92),  # est
    ('2026-01-26', 78.20, 86.20, 74.33),  # est
    ('2026-01-05', 77.70, 85.70, 73.81),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 77.50, 85.50, 73.63),  # est
    ('2025-09-01', 77.20, 85.20, 73.38),  # est
    ('2025-06-02', 78.47, 86.47, 74.55),  # ANCHOR (1y ago GPP gas); diesel & premium est.
    ('2025-03-01', 77.50, 85.50, 73.63),  # est
    ('2025-01-06', 76.90, 84.90, 73.06),  # est
    # ── Historical quarterly ─────────────────────────────────────────────────
    ('2024-07-01', 75.00, 83.00, 71.25),  # est
    ('2024-01-08', 72.00, 80.00, 68.40),  # est
    ('2023-07-03', 70.00, 78.00, 66.50),  # est
    ('2023-01-02', 72.00, 80.00, 68.40),  # est
    ('2022-07-04', 77.00, 85.00, 73.15),  # est — Ukraine war peak near
    ('2022-01-03', 68.00, 76.00, 64.60),  # est
    ('2021-01-04', 58.00, 66.00, 55.10),  # est
    ('2020-06-01', 50.00, 58.00, 47.50),  # est
    ('2020-01-06', 60.00, 68.00, 57.00),  # est
    ('2019-01-07', 62.00, 70.00, 58.90),  # est
    ('2018-10-01', 68.00, 76.00, 64.60),  # est — 2018 oil spike
    ('2018-01-08', 56.00, 64.00, 53.20),  # est
    ('2017-01-09', 52.00, 60.00, 49.40),  # est
    ('2016-06-27', 42.50, 50.50, 40.38),  # ANCHOR — gas all-time low (GPP)
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('uruguay')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='uruguay', rows=70, cols=6)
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

    print(f'\n✅ Uruguay sheet written — {len(ROWS)} rows + header.')
    print('Prices: UYU/litre. Market-based (MIEM/ANCAP monitored).')
    print('NOTE: Gas ATH UYU 88.03 (May 4, 2026); highest in region.')
    print('NOTE: 146% of global avg — among most expensive South America (high taxes).')
    print('NOTE: +12.2% YoY from Jun 2025 (78.47) to current.')
    print('Sources: GlobalPetrolPrices.com/Uruguay (weekly) | MIEM / ANCAP')

if __name__ == '__main__':
    main()
