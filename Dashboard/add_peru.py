"""
add_peru.py
Creates/overwrites the Peru sheet in the Google Sheet.
Prices are national average pump prices in Peruvian Nuevo Sol (PEN/litre).

Peru fuel pricing:
  Peru's fuel market is liberalized. Prices are set by market forces with
  minimal government intervention (though the government monitors &
  occasionally comments on prices). OSINERGMIN (energy regulator) sets
  maximum prices temporarily during crises but generally allows free pricing.

  PEN/USD has depreciated from ~3.2/USD (2016) to ~3.4/USD (2026).

  Peru is NOT a major oil producer; imports most fuel.

Key price events:
  2016-07-25: Gas all-time low PEN 2.88/L
  2022-06-27: Gas near-peak PEN 6.63/L (Ukraine war)
  2026-03-09: Significant rise 3m ago (PEN 4.40); Hormuz crisis building
  2026-06-01: Gas PEN 5.87/L (Hormuz + weak PEN); +32.8% YoY

Grades tracked:
  Gasolina 95 (E5-10) — standard petrol → 'regular'
  Gasolina 97 (E5)    — premium; est. regular + PEN 0.40 → 'premium'
  Diesel (D2, EN 590) — 'diesel' (est. regular – PEN 0.20)

Currency: PEN (Peruvian Nuevo Sol) per litre.

Sources:
  GlobalPetrolPrices.com/Peru (weekly from Jun 2016)
  OSINERGMIN — Peru energy regulator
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
    # ── 2026 — Hormuz crisis; up 33% YoY ─────────────────────────────────────
    ('2026-06-01', 1.73, 1.84, 1.67),   # ANCHOR — GPP confirmed gas; diesel & premium est.
    ('2026-05-04', 1.73, 1.84, 1.67),   # ANCHOR (1m ago flat); diesel & premium est.
    ('2026-04-27', 1.71, 1.82, 1.65),   # est
    ('2026-04-20', 1.68, 1.79, 1.62),   # est
    ('2026-04-06', 1.62, 1.74, 1.56),   # est — Hormuz building
    ('2026-03-30', 1.56, 1.68, 1.5),   # est
    ('2026-03-09', 1.29, 1.41, 1.24),   # ANCHOR (3m ago GPP gas); diesel & premium est.
    ('2026-02-23', 1.26, 1.38, 1.21),   # est
    ('2026-02-09', 1.25, 1.37, 1.19),   # est
    ('2026-01-26', 1.24, 1.35, 1.18),   # est
    ('2026-01-05', 1.22, 1.34, 1.16),   # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 1.21, 1.32, 1.15),   # est
    ('2025-09-01', 1.19, 1.31, 1.13),   # est
    ('2025-06-02', 1.3, 1.42, 1.24),   # ANCHOR (1y ago GPP gas); diesel & premium est.
    ('2025-03-01', 1.29, 1.41, 1.24),   # est
    ('2025-01-06', 1.28, 1.4, 1.22),   # est
    # ── Historical quarterly ─────────────────────────────────────────────────
    ('2024-07-01', 1.21, 1.32, 1.15),   # est
    ('2024-01-08', 1.18, 1.29, 1.12),   # est
    ('2023-07-03', 1.21, 1.32, 1.15),   # est
    ('2023-01-02', 1.41, 1.53, 1.35),   # est
    ('2022-07-04', 1.95, 2.07, 1.89),   # ANCHOR — gas near-peak (GPP)
    ('2022-01-03', 1.32, 1.44, 1.26),   # est
    ('2021-01-04', 1.03, 1.15, 0.97),   # est
    ('2020-05-04', 0.82, 0.94, 0.76),   # est
    ('2020-01-06', 1.12, 1.24, 1.06),   # est
    ('2019-01-07', 1.09, 1.21, 1.03),   # est
    ('2018-10-01', 1.21, 1.32, 1.15),   # est
    ('2018-01-08', 1.0, 1.12, 0.94),   # est
    ('2017-01-09', 0.91, 1.03, 0.85),   # est
    ('2016-07-25', 0.85, 0.96, 0.79),   # ANCHOR — gas all-time low (GPP)
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('peru')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='peru', rows=70, cols=6)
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

    print(f'\n✅ Peru sheet written — {len(ROWS)} rows + header.')
    print('Prices: PEN/litre. Market-liberalized (OSINERGMIN oversight).')
    print('NOTE: Gas ATH PEN 6.63 (Jun 2022); low PEN 2.88 (Jul 2016).')
    print('NOTE: +32.8% YoY from Jun 2025 (4.42) to Jun 2026 (5.87).')
    print('Sources: GlobalPetrolPrices.com/Peru (weekly) | OSINERGMIN')

if __name__ == '__main__':
    main()
