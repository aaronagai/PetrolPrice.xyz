"""
add_bosniaherzegovina.py
Creates/overwrites the Bosnia and Herzegovina sheet in the Google Sheet.
Prices are national average pump prices in Bosnian Convertible Mark (BAM/litre).

Bosnia and Herzegovina fuel pricing:
  Bosnia and Herzegovina uses the Convertible Mark (BAM, or KM), permanently
  pegged to the Deutsche Mark and then EUR at 1.95583 BAM/EUR (currency board
  established in 1997, same rate as BGN). Bosnia is NOT an EU member.

  Fuel prices are market-driven with no unified national price cap. Prices
  are published weekly by the Regulatory Commission for Energy (DERK) and
  tracked by GlobalPetrolPrices.com.

  Grades tracked:
    Premium 95 (RON 95) → 'regular'
    Premium 98 (RON 98) → est. as regular + BAM 0.20 → 'premium'
    Diesel              → 'diesel'

  NOTE: All rows estimated. Confirmed GPP anchors: Apr 2020 (min),
    Jul 2022 (max), 1m ago, current.
  NOTE: BAM/EUR is fixed at 1.95583 throughout — same as BGR/EUR.

Key price events:
  2020-04-27: Gas all-time low BAM 1.61/L (COVID)
  2022-07-04: Gas all-time high BAM 3.49/L (Ukraine war)
  2026-06-01: BAM 2.99/L gasoline (+29.4% YoY); diesel est. ~BAM 2.85/L
  At fixed 1.95583 BAM/EUR: BAM 2.99 = €1.53/L (reasonable for Balkans)

Currency: BAM (Bosnian Convertible Mark) per litre; 1.95583 BAM = 1 EUR (fixed).

Sources:
  GlobalPetrolPrices.com/Bosnia-and-Herzegovina (weekly from Jun 2016)
  DERK — Regulatory Commission for Energy, Bosnia and Herzegovina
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
    # ── 2026 — Hormuz crisis drove prices toward 2022 highs ──────────────────
    ('2026-06-01', 2.99, 3.19, 2.85),  # ANCHOR — GPP confirmed; diesel & premium est.
    ('2026-05-25', 2.95, 3.15, 2.82),  # est
    ('2026-05-04', 2.93, 3.13, 2.80),  # ANCHOR (1m ago GPP 2.93); diesel & premium est.
    ('2026-04-27', 2.90, 3.10, 2.78),  # est
    ('2026-04-20', 2.85, 3.05, 2.75),  # est
    ('2026-04-13', 2.80, 3.00, 2.70),  # est
    ('2026-04-06', 2.75, 2.95, 2.66),  # est — Hormuz building
    ('2026-03-30', 2.70, 2.90, 2.60),  # est
    ('2026-03-23', 2.65, 2.85, 2.55),  # est
    ('2026-03-16', 2.55, 2.75, 2.46),  # est
    ('2026-03-09', 2.45, 2.65, 2.37),  # est
    ('2026-03-02', 2.38, 2.58, 2.30),  # est
    ('2026-02-23', 2.35, 2.55, 2.27),  # est
    ('2026-02-09', 2.32, 2.52, 2.24),  # est
    ('2026-01-26', 2.30, 2.50, 2.22),  # est
    ('2026-01-05', 2.30, 2.50, 2.22),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 2.31, 2.51, 2.23),  # est
    ('2025-09-01', 2.30, 2.50, 2.22),  # est
    ('2025-06-02', 2.31, 2.51, 2.23),  # est — 1y ago (~2.31; 29.4% below current)
    ('2025-03-01', 2.32, 2.52, 2.24),  # est
    ('2025-01-06', 2.35, 2.55, 2.27),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 2.50, 2.70, 2.42),  # est
    ('2024-01-08', 2.60, 2.80, 2.52),  # est
    ('2023-07-03', 2.60, 2.80, 2.52),  # est
    ('2023-01-02', 2.80, 3.00, 2.72),  # est — elevated post-2022
    ('2022-07-04', 3.49, 3.69, 3.38),  # ANCHOR — gas all-time high (GPP); diesel est.
    ('2022-01-03', 2.50, 2.70, 2.42),  # est — pre-Ukraine
    ('2021-01-04', 2.00, 2.20, 1.93),  # est — COVID recovery
    ('2020-04-27', 1.61, 1.81, 1.55),  # ANCHOR — gas all-time low (GPP); diesel est.
    ('2020-01-06', 2.25, 2.45, 2.17),  # est — pre-COVID
    ('2019-01-07', 2.20, 2.40, 2.12),  # est
    ('2018-10-01', 2.50, 2.70, 2.40),  # est — 2018 oil spike
    ('2018-01-08', 2.10, 2.30, 2.00),  # est
    ('2017-01-09', 2.00, 2.20, 1.90),  # est
    ('2016-06-27', 1.80, 2.00, 1.72),  # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('bosnia_and_herzegovina')
        print("Found existing Bosnia and Herzegovina sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Bosnia and Herzegovina sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='bosnia_and_herzegovina', rows=80, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1)
                    print(f"  Rate limited — waiting {wait}s before retry {attempt + 2}/4...")
                    time.sleep(wait)
                else:
                    raise

    time.sleep(1)
    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)
    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Bosnia and Herzegovina sheet written — {len(ROWS)} rows + header.')
    print('Prices: BAM/litre. National pump price (1.95583 BAM = 1 EUR, fixed).')
    print('NOTE: premium (98) estimated as regular + BAM 0.20 throughout.')
    print('NOTE: Gas ATH BAM 3.49 (Jul 2022); gas all-time low BAM 1.61 (Apr 2020).')
    print('Sources: GlobalPetrolPrices.com/Bosnia-and-Herzegovina | DERK')

if __name__ == '__main__':
    main()
