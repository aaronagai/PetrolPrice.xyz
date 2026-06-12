"""
add_colombia.py
Creates/overwrites the Colombia sheet in the Google Sheet.
Prices are national average pump prices in Colombian Peso (COP/litre).

Colombia fuel pricing:
  Colombia is a mid-size oil producer (Ecopetrol state oil company).
  Fuel prices are partially regulated: the government sets a maximum
  price through SICOM (Sistema de Información de Combustibles) which
  is updated monthly based on international reference prices and
  COP/USD exchange rate. Retail prices must not exceed this cap.

  COP/USD has depreciated from ~3,000/USD (2016) to ~3,548/USD (2026).

  Gas has been essentially flat YoY (+0.1%) from Jun 2025 to Jun 2026,
  but rose 5.1% in the last 3 months (Hormuz), and the all-time high
  was set in January 2026 (COP 4,241.81/L = near-ATH).

  Grades tracked:
    Corriente (RON 87) — standard petrol (dominant in Colombia) → 'regular'
    Extra (RON 95)     — premium; est. as regular + COP 500 → 'premium'
    ACPM (Diesel)      → 'diesel' (government-subsidised; cheaper than gas)

  NOTE: Colombia's 'corriente' is RON 87 — lower than the international
    standard 95 tracked by GPP. The GPP price likely reflects the
    corriente grade. Premium (Extra, 95 octane) costs more.

Key price events:
  2016-06-27: Gas low COP 1,974.58/L (data start)
  2026-01-05: Gas all-time high COP 4,241.81/L (Hormuz / COP weakness)
  2026-06-01: Gas COP 4,186.60/L (easing from ATH; stable month-to-month)

Currency: COP (Colombian Peso) per litre.

Sources:
  GlobalPetrolPrices.com/Colombia (weekly from Jun 2016)
  SICOM / MinMinas Colombia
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
    # ── Jun 2026 — near ATH; stable past month ───────────────────────────────
    ('2026-06-01', 1.17, 1.31, 1.07),  # ANCHOR — GPP confirmed gas; diesel & premium est.
    ('2026-05-04', 1.17, 1.31, 1.07),  # est — flat (0% change 1m ago confirms same)
    ('2026-04-27', 1.16, 1.3, 1.06),  # est
    ('2026-04-20', 1.15, 1.29, 1.04),  # est
    ('2026-04-06', 1.14, 1.28, 1.03),  # est — 3m ago: 3980; building to ~4050
    ('2026-03-30', 1.12, 1.26, 1.02),  # est
    ('2026-03-16', 1.12, 1.26, 1.01),  # ANCHOR (3m ago GPP gas ≈3980); diesel & premium est.
    ('2026-03-02', 1.12, 1.26, 1.01),  # est — flat
    ('2026-02-23', 1.12, 1.26, 1.01),  # est
    ('2026-02-09', 1.12, 1.26, 1.01),  # est
    ('2026-01-26', 1.15, 1.29, 1.04),  # est — rising toward Jan ATH
    ('2026-01-05', 1.19, 1.33, 1.08),  # ANCHOR — gas ATH (GPP Jan 5 2026); diesel & premium est.
    ('2025-12-29', 1.18, 1.32, 1.07),  # est
    ('2025-12-15', 1.16, 1.3, 1.06),  # est
    ('2025-12-01', 1.15, 1.29, 1.05),  # est
    ('2025-11-03', 1.15, 1.29, 1.05),  # est
    ('2025-10-06', 1.15, 1.29, 1.05),  # est
    ('2025-09-01', 1.15, 1.29, 1.05),  # est
    ('2025-08-04', 1.15, 1.29, 1.05),  # est
    ('2025-07-07', 1.16, 1.3, 1.06),  # est
    ('2025-06-02', 1.17, 1.31, 1.07),  # ANCHOR (1y ago GPP gas ≈4183); diesel & premium est.
    ('2025-03-01', 1.15, 1.29, 1.05),  # est
    ('2025-01-06', 1.14, 1.28, 1.03),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 1.09, 1.23, 0.99),  # est
    ('2024-01-08', 1.04, 1.18, 0.94),  # est
    ('2023-07-03', 0.98, 1.12, 0.89),  # est
    ('2023-01-02', 0.95, 1.09, 0.87),  # est
    ('2022-07-04', 0.9, 1.04, 0.82),  # est — Ukraine war peak
    ('2022-01-03', 0.73, 0.87, 0.66),  # est
    ('2021-01-04', 0.62, 0.76, 0.56),  # est — COVID recovery; COP ~3,400/USD
    ('2020-05-04', 0.53, 0.67, 0.48),  # est — COVID low; COP ~3,800/USD
    ('2020-01-06', 0.67, 0.81, 0.61),  # est
    ('2019-01-07', 0.67, 0.81, 0.61),  # est
    ('2018-10-01', 0.7, 0.84, 0.64),  # est — 2018 oil spike
    ('2018-01-08', 0.59, 0.73, 0.54),  # est
    ('2017-01-09', 0.58, 0.72, 0.52),  # est
    ('2016-06-27', 0.55, 0.69, 0.5),  # ANCHOR — gas data start min (GPP)
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('colombia')
        print("Found existing Colombia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Colombia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='colombia', rows=80, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1); print(f"  Rate limited — waiting {wait}s..."); time.sleep(wait)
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

    print(f'\n✅ Colombia sheet written — {len(ROWS)} rows + header.')
    print('Prices: COP/litre. SICOM-regulated maximum pump price (monthly).')
    print('NOTE: Colombia tracks Gasolina Corriente (RON 87). Premium (Extra, 95) est. +COP 500.')
    print('NOTE: Gas ATH COP 4,241.81 (Jan 5, 2026); min COP 1,974.58 (Jun 2016).')
    print('NOTE: Diesel (ACPM) subsidised; est. ~10% cheaper than corriente.')
    print('Sources: GlobalPetrolPrices.com/Colombia (weekly) | SICOM / MinMinas Colombia')

if __name__ == '__main__':
    main()
