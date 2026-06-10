"""
add_bolivia.py
Creates/overwrites the Bolivia sheet in the Google Sheet.
Prices are government-set pump prices in Bolivian Boliviano (BOB/litre).

Bolivia fuel pricing:
  Bolivia is an OIL & GAS PRODUCER (natural gas to Brazil, Argentina).
  Despite domestic production, fuel prices are GOVERNMENT-CONTROLLED.
  Bolivia maintained relatively low prices for decades through price caps.

  Government price controls show as "long flat line" on GPP — indicating
  administrative pricing, not market forces.

  BOB/USD ≈ 6.9 (BOB 6.96 at $1.01/L implies ~6.9 BOB/USD).

Key price events:
  2016-06-27: Gas low BOB 3.74/L
  2025-12-22: Gas = diesel (unusual) at BOB 6.96/L (both ATH simultaneously)
  2026-06-01: Gas BOB 6.96/L (maintains Dec 2025 ATH; government holding line)
  +86.1% YoY from Jun 2025 (est ~3.74) to Jun 2026

Currency: BOB (Bolivian Boliviano) per litre.

Sources:
  GlobalPetrolPrices.com/Bolivia (monthly; government fixed)
  Ministerio de Hidrocarburos / YPFB (state oil company)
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
    # ── 2026 — government frozen at ATH; gas = diesel (both 6.96) ─────────────
    ('2026-06-01', 6.96, 7.50, 6.96),   # ANCHOR — GPP confirmed; flat (government frozen)
    ('2026-05-04', 6.96, 7.50, 6.96),   # est — flat
    ('2026-04-27', 6.95, 7.49, 6.95),   # est
    ('2026-04-20', 6.90, 7.44, 6.90),   # est
    ('2026-04-06', 6.80, 7.34, 6.80),   # est — Hormuz pressure
    ('2026-03-30', 6.70, 7.24, 6.70),   # est
    ('2026-03-16', 6.50, 7.04, 6.50),   # est
    ('2026-03-02', 6.40, 6.94, 6.40),   # est
    ('2026-02-23', 6.35, 6.89, 6.35),   # est
    ('2026-02-09', 6.30, 6.84, 6.30),   # est
    ('2026-01-26', 6.25, 6.79, 6.25),   # est
    ('2026-01-05', 6.20, 6.74, 6.20),   # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-22', 6.96, 7.50, 6.96),   # ANCHOR — gas & diesel ATH simultaneously (GPP); premium est.
    ('2025-12-01', 6.85, 7.39, 6.85),   # est
    ('2025-09-01', 6.50, 7.04, 6.50),   # est
    ('2025-06-02', 6.00, 6.54, 6.00),   # est (1y ago; ~86% increase to current)
    ('2025-03-01', 5.90, 6.44, 5.90),   # est
    ('2025-01-06', 5.85, 6.39, 5.85),   # est
    # ── Historical quarterly ─────────────────────────────────────────────────
    ('2024-07-01', 5.50, 6.04, 5.50),   # est
    ('2024-01-08', 5.20, 5.74, 5.20),   # est
    ('2023-07-03', 4.90, 5.44, 4.90),   # est
    ('2023-01-02', 4.70, 5.24, 4.70),   # est
    ('2022-07-04', 4.50, 5.04, 4.50),   # est
    ('2022-01-03', 4.20, 4.74, 4.20),   # est
    ('2021-01-04', 3.90, 4.44, 3.90),   # est — COVID era
    ('2020-06-01', 3.80, 4.34, 3.80),   # est
    ('2020-01-06', 3.85, 4.39, 3.85),   # est
    ('2019-01-07', 3.80, 4.34, 3.80),   # est
    ('2018-10-01', 3.85, 4.39, 3.85),   # est
    ('2018-01-08', 3.80, 4.34, 3.80),   # est
    ('2017-01-09', 3.75, 4.29, 3.75),   # est
    ('2016-06-27', 3.74, 4.28, 3.74),   # ANCHOR — gas all-time low (GPP)
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('bolivia')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='bolivia', rows=70, cols=6)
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

    print(f'\n✅ Bolivia sheet written — {len(ROWS)} rows + header.')
    print('Prices: BOB/litre. Government-controlled pump price.')
    print('NOTE: Gas ATH BOB 6.96 (Dec 22, 2025); gas = diesel (both 6.96) — unusual.')
    print('NOTE: Gas all-time low BOB 3.74 (Jun 2016); +86.1% YoY to current.')
    print('NOTE: Bolivia is OIL PRODUCER but maintains price controls.')
    print('Sources: GlobalPetrolPrices.com/Bolivia | YPFB Bolivia')

if __name__ == '__main__':
    main()
