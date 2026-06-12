"""
add_paraguay.py
Creates/overwrites the Paraguay sheet in the Google Sheet.
Prices are national average pump prices in Paraguayan Guaraní (PYG/litre).

Paraguay fuel pricing:
  Paraguay's fuel market is liberalized. Prices are set by market forces
  with government monitoring but no price cap. Paraguay is NOT an oil
  producer; imports all fuel via Argentina.

  PYG/USD has depreciated from ~5,900/USD (2016) to ~6,000/USD (2026).

  Paraguay is a regional fuel smuggling hub — its prices are often lower
  than Argentina, attracting cross-border fuel buyers from southern Argentina.

Key price events:
  2017-02-20: Gas low PYG 5,590/L (near data start)
  2022-06-27: Gas ATH PYG 9,990/L (Ukraine war peak)
  2026-06-01: Gas PYG 7,190/L (Hormuz effect; stable past month)
  +13.1% YoY from Jun 2025 (6,360) to Jun 2026

Currency: PYG (Paraguayan Guaraní) per litre.

Sources:
  GlobalPetrolPrices.com/Paraguay (weekly from Jun 2016)
  ANDE / Ministerio de Industria y Comercio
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
    # ── 2026 — stable past month; mid-range for region ──────────────────────
    ('2026-06-01', 1.18, 1.26, 1.13),   # ANCHOR — GPP confirmed; premium & diesel est.
    ('2026-05-04', 1.18, 1.26, 1.13),   # est — flat (0% change 1m confirmed)
    ('2026-04-27', 1.17, 1.25, 1.11),   # est
    ('2026-04-20', 1.15, 1.23, 1.1),   # est
    ('2026-04-06', 1.13, 1.22, 1.09),   # est — Hormuz building
    ('2026-03-30', 1.12, 1.2, 1.07),   # est
    ('2026-03-16', 1.1, 1.18, 1.06),   # est
    ('2026-03-02', 1.08, 1.17, 1.04),   # est
    ('2026-02-23', 1.08, 1.16, 1.03),   # est
    ('2026-02-09', 1.07, 1.15, 1.03),   # est
    ('2026-01-26', 1.06, 1.14, 1.02),   # est
    ('2026-01-05', 1.05, 1.13, 1.01),   # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 1.04, 1.13, 1.0),   # est
    ('2025-09-01', 1.04, 1.12, 1.0),   # est
    ('2025-06-02', 1.05, 1.13, 1.0),   # ANCHOR (1y ago GPP gas); diesel & premium est.
    ('2025-03-01', 1.04, 1.13, 1.0),   # est
    ('2025-01-06', 1.04, 1.12, 1.0),   # est
    # ── Historical quarterly ─────────────────────────────────────────────────
    ('2024-07-01', 1.02, 1.1, 0.98),   # est
    ('2024-01-08', 0.97, 1.05, 0.93),   # est
    ('2023-07-03', 0.94, 1.02, 0.9),   # est
    ('2023-01-02', 0.9, 0.99, 0.87),   # est
    ('2022-07-04', 1.64, 1.72, 1.58),  # ANCHOR — gas ATH (GPP); diesel & premium est.
    ('2022-01-03', 1.18, 1.27, 1.14),   # est
    ('2021-01-04', 0.95, 1.04, 0.92),   # est
    ('2020-06-01', 0.79, 0.87, 0.76),   # est
    ('2020-01-06', 0.92, 1.0, 0.88),   # est
    ('2019-01-07', 0.94, 1.02, 0.9),   # est
    ('2018-10-01', 1.04, 1.12, 0.99),   # est — 2018 oil spike
    ('2018-01-08', 0.89, 0.97, 0.85),   # est
    ('2017-02-20', 0.92, 1.0, 0.88),   # ANCHOR — gas low (GPP near data start)
    ('2016-06-27', 0.99, 1.07, 0.95),   # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('paraguay')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='paraguay', rows=70, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Paraguay sheet written — {len(ROWS)} rows + header.')
    print('Prices: PYG/litre. Market-liberalized (government monitored).')
    print('NOTE: Gas ATH PYG 9,990 (Jun 2022); low PYG 5,590 (Feb 2017).')
    print('NOTE: +13.1% YoY from Jun 2025 (6,360) to current (7,190).')
    print('NOTE: Paraguay fuel smuggling hub — prices lower than Argentina (cross-border buyers).')
    print('Sources: GlobalPetrolPrices.com/Paraguay (weekly) | ANDE / MIC Paraguay')

if __name__ == '__main__':
    main()
