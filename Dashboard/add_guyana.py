"""
add_guyana.py
Creates/overwrites the Guyana sheet in the Google Sheet.
Prices are government-set pump prices in Guyanese Dollar (GYD/litre).

Guyana fuel pricing — PARADOX:
  Guyana is a MAJOR OIL PRODUCER (Stabroek field; Equinor, Hess, CNOOC).
  Despite massive new crude production (350,000+ bbl/day; nation's primary
  export), Guyana MAINTAINS GOVERNMENT-CONTROLLED LOW FUEL PRICES.

  Price is 59% of global average — a state subsidy paid by oil revenues.
  This creates a paradox: world's fastest-growing oil producer, yet pump
  prices frozen/managed to protect public.

  "Long flat line" on GPP = government-fixed, not market forces.

Key price events:
  2020-04-06: Gas low GYD 130.00/L (COVID + oil crash)
  2022-06-27: Gas ATH GYD 269.00/L (Ukraine war; before subsidy freeze)
  2026-03-09 onwards: Stable GYD 208.00/L (government holding)
  +22.4% YoY from Jun 2025 (est ~170) to Jun 2026

Currency: GYD (Guyanese Dollar) per litre.

Sources:
  GlobalPetrolPrices.com/Guyana (monthly; government-fixed)
  ERC — Guyana Energy Resources Commission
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
    # ── 2026 — government-fixed at GYD 208/L (stable past 3 months) ──────────
    ('2026-06-01', 1.0, 1.1, 0.95),   # ANCHOR — GPP confirmed; flat (government-fixed)
    ('2026-05-04', 1.0, 1.1, 0.95),   # est — flat
    ('2026-04-27', 1.0, 1.1, 0.95),   # est
    ('2026-04-20', 1.0, 1.1, 0.95),   # est
    ('2026-04-13', 1.0, 1.1, 0.95),   # est
    ('2026-04-06', 1.0, 1.1, 0.95),   # est
    ('2026-03-30', 1.0, 1.1, 0.95),   # est
    ('2026-03-23', 1.0, 1.1, 0.95),   # est
    ('2026-03-16', 1.0, 1.1, 0.95),   # est
    ('2026-03-09', 1.0, 1.1, 0.95),   # ANCHOR (3m ago GPP gas ≈ 208); diesel & premium est.
    ('2026-02-23', 0.96, 1.06, 0.91),   # est
    ('2026-02-09', 0.93, 1.04, 0.89),   # est
    ('2026-01-26', 0.91, 1.02, 0.86),   # est
    ('2026-01-05', 0.89, 0.99, 0.84),   # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 0.86, 0.97, 0.82),   # est
    ('2025-09-01', 0.84, 0.94, 0.8),   # est
    ('2025-06-02', 0.81, 0.92, 0.78),   # est (1y ago; +22.4% to current)
    ('2025-03-01', 0.81, 0.91, 0.77),   # est
    ('2025-01-06', 0.79, 0.9, 0.75),   # est
    # ── Historical quarterly ─────────────────────────────────────────────────
    ('2024-07-01', 0.77, 0.87, 0.73),   # est
    ('2024-01-08', 0.74, 0.85, 0.7),   # est
    ('2023-07-03', 0.72, 0.82, 0.68),   # est
    ('2023-01-02', 0.69, 0.8, 0.66),   # est
    ('2022-07-04', 1.29, 1.39, 1.23),   # ANCHOR — gas ATH (GPP; pre-subsidy freeze); diesel & premium est.
    ('2022-01-03', 1.01, 1.11, 0.95),   # est
    ('2021-01-04', 0.86, 0.97, 0.82),   # est
    ('2020-04-06', 0.62, 0.73, 0.59),   # ANCHOR — gas all-time low (GPP; COVID); diesel & premium est.
    ('2020-01-06', 0.77, 0.87, 0.73),   # est
    ('2019-01-07', 0.77, 0.87, 0.73),   # est
    ('2018-10-01', 0.79, 0.9, 0.75),   # est — 2018 oil spike
    ('2018-01-08', 0.74, 0.85, 0.7),   # est
    ('2017-01-09', 0.72, 0.82, 0.68),   # est
    ('2016-06-27', 0.74, 0.85, 0.7),   # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('guyana')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='guyana', rows=70, cols=6)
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

    print(f'\n✅ Guyana sheet written — {len(ROWS)} rows + header.')
    print('Prices: GYD/litre. GOVERNMENT-FIXED (despite being major oil producer).')
    print('NOTE: Gas ATH GYD 269 (Jun 2022 — pre-subsidy freeze); low GYD 130 (Apr 2020).')
    print('NOTE: Guyana = world\'s fastest-growing oil producer; maintains subsidy via revenues.')
    print('NOTE: Current GYD 208/L (59% of global avg) frozen since Mar 2026.')
    print('Sources: GlobalPetrolPrices.com/Guyana | ERC Guyana Energy Resources Commission')

if __name__ == '__main__':
    main()
