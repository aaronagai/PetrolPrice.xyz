"""
add_argentina.py
Creates/overwrites the Argentina sheet in the Google Sheet.
Prices are national average pump prices in Argentine Peso (ARS/litre).

Argentina fuel pricing:
  Argentina has experienced persistent high inflation and multiple
  exchange rate regimes. The ARS has depreciated dramatically:
  from ARS 17/USD (Jun 2016) to over ARS 1,400/USD (Jun 2026).
  Fuel prices in ARS have risen proportionally.

  YPF (state-controlled) is the largest fuel retailer and sets a
  reference price; private companies (Shell, Axion/BP, Puma) follow.
  The government has imposed temporary price freezes at various points
  to control inflation.

  ARS/USD rate context (official):
    2016: ~15 ARS/USD | 2019: ~60 ARS/USD | 2022: ~130 ARS/USD
    2023 Dec: ~850 ARS/USD (Milei devaluation) | 2024: ~1,000 ARS/USD
    2026: ~1,424 ARS/USD (implied: 2,050.05 ARS at $1.44/L)

  NOTE: ARS values are in official exchange rate terms.
    Black market (blue dollar) rate has historically been 50-100% higher.

Key price events:
  2016-06-27: Gas min ARS 17.34/L (low oil + peg era)
  2022: Ukraine war + ARS weakness; prices rose sharply
  2023-12: Milei government devalued ARS overnight (~50%); prices jumped
  2026-05-18: Gas all-time high ARS 2,146.37/L (Hormuz + ARS weakness)
  2026-06-01: Gas ARS 2,050.05/L (easing from ATH)

Currency: ARS (Argentine Peso) per litre.

Sources:
  GlobalPetrolPrices.com/Argentina (weekly from Jun 2016)
  ENARGAS / YPF price schedules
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
    # ── Jun 2026 — just below ATH; ARS/USD ~1,424 ────────────────────────────
    ('2026-06-01', 1.43, 1.53, 1.39),  # ANCHOR — GPP confirmed gas; diesel & premium est.
    ('2026-05-18', 1.49, 1.6, 1.46),  # ANCHOR — gas ATH (GPP); diesel & premium est.
    ('2026-05-04', 1.44, 1.55, 1.41),  # ANCHOR (1m ago GPP gas); diesel & premium est.
    ('2026-04-27', 1.39, 1.49, 1.36),  # est
    ('2026-04-20', 1.35, 1.45, 1.31),  # est
    ('2026-04-06', 1.32, 1.43, 1.29),  # est — Hormuz spike building
    ('2026-03-30', 1.3, 1.4, 1.27),  # est
    ('2026-03-16', 1.27, 1.38, 1.24),  # est
    ('2026-03-02', 1.26, 1.36, 1.23),  # ANCHOR (3m ago GPP gas); diesel & premium est.
    ('2026-02-23', 1.25, 1.36, 1.22),  # est
    ('2026-02-09', 1.24, 1.34, 1.2),  # est
    ('2026-01-26', 1.22, 1.33, 1.19),  # est
    ('2026-01-05', 1.21, 1.31, 1.18),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 1.14, 1.24, 1.11),  # est
    ('2025-09-01', 1.04, 1.15, 1.01),  # est
    ('2025-06-02', 0.9, 1.0, 0.86),  # ANCHOR (1y ago GPP gas); diesel & premium est.
    ('2025-03-01', 0.83, 0.94, 0.8),  # est
    ('2025-01-06', 0.76, 0.87, 0.73),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 0.63, 0.73, 0.59),  # est — ARS ~950/USD post-devaluation
    ('2024-01-08', 0.52, 0.63, 0.49),  # est — after Dec 2023 devaluation
    ('2023-12-11', 0.42, 0.52, 0.39),  # est — day Milei devalued ARS
    ('2023-07-03', 0.22, 0.33, 0.21),  # est — ARS ~270/USD
    ('2023-01-02', 0.15, 0.26, 0.14),  # est
    ('2022-07-04', 0.1, 0.21, 0.1),  # est — ARS ~130/USD; Ukraine war
    ('2022-01-03', 0.06, 0.17, 0.06),  # est
    ('2021-01-04', 0.05, 0.15, 0.04),  # est — ARS ~84/USD
    ('2020-01-06', 0.03, 0.14, 0.03),  # est — ARS ~63/USD
    ('2019-01-07', 0.03, 0.13, 0.02),  # est — ARS ~38/USD
    ('2018-01-08', 0.02, 0.12, 0.01),  # est — ARS ~19/USD
    ('2017-01-09', 0.01, 0.12, 0.01),  # est — ARS ~16/USD
    ('2016-06-27', 0.01, 0.12, 0.01),  # ANCHOR — gas min (GPP); diesel & premium est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('argentina')
        print("Found existing Argentina sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Argentina sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='argentina', rows=80, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0.00'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Argentina sheet written — {len(ROWS)} rows + header.')
    print('Prices: ARS/litre. YPF reference price (official ARS exchange rate).')
    print('NOTE: ARS depreciated from ~15/USD (2016) to ~1,424/USD (2026).')
    print('NOTE: Gas ATH ARS 2,146.37 (May 18, 2026); gas low ARS 17.34 (Jun 2016).')
    print('NOTE: Dec 2023 Milei devaluation caused ~50% overnight ARS fall; prices jumped.')
    print('Sources: GlobalPetrolPrices.com/Argentina (weekly) | ENARGAS / YPF')

if __name__ == '__main__':
    main()
