"""
add_suriname.py
Creates/overwrites the Suriname sheet in the Google Sheet.
Prices are government-set pump prices in Surinamese Dollar (SRD/litre).

Suriname fuel pricing:
  Suriname uses the Surinamese Dollar (SRD). Fuel prices are GOVERNMENT-
  CONTROLLED. The government sets maximum pump prices; price adjustments
  are infrequent administrative decisions.

  SRD/USD ≈ 37.15 (SRD 48.32 at USD 1.30 implies 37.15 SRD/USD).

  Suriname is emerging as an oil producer (TotalEnergies Liza field; production
  started 2020). Despite oil production, prices remain government-controlled
  and subsidized (lower than neighboring Guyana in USD terms).

Key price events:
  2016-06-27: Gas low SRD 4.26/L (data start; lower subsidy rate)
  2026-03-23: Gas ATH SRD 48.32/L (price freeze since then)
  2026-06-01: Gas SRD 48.32/L (frozen at ATH; flat 3m)
  +10.7% YoY from Jun 2025 (est ~43.60) to current

Currency: SRD (Surinamese Dollar) per litre.

Sources:
  GlobalPetrolPrices.com/Suriname (monthly; government-fixed)
  REMU / CVF — Suriname energy/fuel regulators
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
    # ── 2026 — government-frozen at ATH; flat 3 months ──────────────────────
    ('2026-06-01', 48.32, 52.32, 45.90),  # ANCHOR — GPP confirmed; frozen (government-fixed)
    ('2026-05-04', 48.32, 52.32, 45.90),  # est — flat
    ('2026-04-27', 48.32, 52.32, 45.90),  # est
    ('2026-04-20', 48.32, 52.32, 45.90),  # est
    ('2026-04-13', 48.32, 52.32, 45.90),  # est
    ('2026-04-06', 48.32, 52.32, 45.90),  # est
    ('2026-03-30', 48.32, 52.32, 45.90),  # est
    ('2026-03-23', 48.32, 52.32, 45.90),  # ANCHOR — gas ATH (GPP); frozen since
    ('2026-03-16', 48.00, 52.00, 45.60),  # est
    ('2026-03-09', 47.50, 51.50, 45.12),  # est
    ('2026-02-23', 47.00, 51.00, 44.65),  # est
    ('2026-02-09', 46.50, 50.50, 44.17),  # est
    ('2026-01-26', 46.00, 50.00, 43.70),  # est
    ('2026-01-05', 45.50, 49.50, 43.22),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 45.00, 49.00, 42.75),  # est
    ('2025-09-01', 44.50, 48.50, 42.27),  # est
    ('2025-06-02', 43.60, 47.60, 41.42),  # est (1y ago; +10.7% to current)
    ('2025-03-01', 43.00, 47.00, 40.85),  # est
    ('2025-01-06', 42.50, 46.50, 40.37),  # est
    # ── Historical quarterly ─────────────────────────────────────────────────
    ('2024-07-01', 40.00, 44.00, 38.00),  # est
    ('2024-01-08', 35.00, 39.00, 33.25),  # est
    ('2023-07-03', 32.00, 36.00, 30.40),  # est
    ('2023-01-02', 30.00, 34.00, 28.50),  # est
    ('2022-07-04', 28.00, 32.00, 26.60),  # est
    ('2022-01-03', 24.00, 28.00, 22.80),  # est
    ('2021-01-04', 20.00, 24.00, 19.00),  # est
    ('2020-06-01', 16.00, 20.00, 15.20),  # est — early COVID
    ('2020-01-06', 18.00, 22.00, 17.10),  # est
    ('2019-01-07', 17.50, 21.50, 16.62),  # est
    ('2018-10-01', 18.00, 22.00, 17.10),  # est — 2018 oil spike
    ('2018-01-08', 15.00, 19.00, 14.25),  # est
    ('2017-01-09', 12.00, 16.00, 11.40),  # est
    ('2016-06-27', 4.26, 8.26, 4.05),   # ANCHOR — gas all-time low (GPP; data start)
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('suriname')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='suriname', rows=70, cols=6)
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

    print(f'\n✅ Suriname sheet written — {len(ROWS)} rows + header.')
    print('Prices: SRD/litre. GOVERNMENT-FIXED (emerging oil producer).')
    print('NOTE: Gas ATH SRD 48.32 (Mar 23, 2026); frozen since (stable past 3m).')
    print('NOTE: Gas all-time low SRD 4.26 (Jun 2016 — data start).')
    print('NOTE: +10.7% YoY from Jun 2025 (43.60) to current (48.32).')
    print('SOURCE: GlobalPetrolPrices.com/Suriname | REMU / CVF Suriname regulators')

if __name__ == '__main__':
    main()
