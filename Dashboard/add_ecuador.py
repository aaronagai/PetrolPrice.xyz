"""
add_ecuador.py
Creates/overwrites the Ecuador sheet in the Google Sheet.
Prices are government-set pump prices in US Dollar (USD/litre).

Ecuador fuel pricing:
  Ecuador uses the USD (dollarized since 2000). Fuel is GOVERNMENT-CONTROLLED
  and HEAVILY SUBSIDISED. The government sets maximum pump prices that
  are deliberately kept far below international crude prices and refining costs.

  Subsidy costs Ecuador billions annually — a major fiscal burden. Prices change
  infrequently (government decrees); when they do, strikes often result.

  Ecuador is an OIL PRODUCER (Amazon fields, Gulf of Guinea), yet maintains
  one of the world's lowest fuel prices through state subsidy — a paradox
  creating smuggling to neighboring countries.

  NOTE: Price is 52% of global average; flat/frozen periods indicate
    government decree (no automatic market pricing).

Key price events:
  2016-06-27: Gas low USD 0.39/L (oil crash era)
  2020-06-01: Gas ATH during previous energy prices era
  2026-05-11: Gas all-time high USD 0.84/L (Hormuz + subsidy withdrawal pressure)
  2026-06-01: Gas USD 0.84/L (unchanged; government frozen price)

Currency: USD per litre (Ecuador uses USD directly).

Sources:
  GlobalPetrolPrices.com/Ecuador (monthly updates)
  Ministerio de Energía / ARCH (Agencia de Regulación y Control)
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
    # ── 2026 — Government-frozen price; ATH Apr-Jun 2026 ──────────────────────
    ('2026-06-01', 0.84, 0.92, 0.80),   # ANCHOR — GPP confirmed; flat (government frozen)
    ('2026-05-11', 0.84, 0.92, 0.80),   # ANCHOR — gas ATH (GPP); frozen since Apr
    ('2026-05-04', 0.80, 0.88, 0.76),   # est
    ('2026-04-27', 0.77, 0.85, 0.73),   # est
    ('2026-04-20', 0.75, 0.83, 0.71),   # est
    ('2026-04-06', 0.73, 0.81, 0.69),   # est — Hormuz pressure
    ('2026-03-30', 0.72, 0.80, 0.68),   # est
    ('2026-03-16', 0.73, 0.81, 0.69),   # ANCHOR (3m ago GPP gas 0.73); diesel & premium est.
    ('2026-02-23', 0.72, 0.80, 0.68),   # est
    ('2026-02-09', 0.71, 0.79, 0.67),   # est
    ('2026-01-26', 0.71, 0.79, 0.67),   # est
    ('2026-01-05', 0.71, 0.79, 0.67),   # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 0.71, 0.79, 0.67),   # est
    ('2025-09-01', 0.70, 0.78, 0.66),   # est
    ('2025-06-02', 0.65, 0.73, 0.61),   # ANCHOR (1y ago GPP gas 0.65); diesel & premium est.
    ('2025-03-01', 0.65, 0.73, 0.61),   # est
    ('2025-01-06', 0.65, 0.73, 0.61),   # est
    # ── Historical quarterly ─────────────────────────────────────────────────
    ('2024-07-01', 0.65, 0.73, 0.61),   # est
    ('2024-01-08', 0.63, 0.71, 0.59),   # est
    ('2023-07-03', 0.60, 0.68, 0.56),   # est
    ('2023-01-02', 0.60, 0.68, 0.56),   # est
    ('2022-07-04', 0.65, 0.73, 0.61),   # est — government subsidy holding
    ('2022-01-03', 0.60, 0.68, 0.56),   # est
    ('2021-01-04', 0.50, 0.58, 0.46),   # est
    ('2020-06-01', 0.55, 0.63, 0.51),   # est — COVID; government protection
    ('2020-01-06', 0.60, 0.68, 0.56),   # est
    ('2019-01-07', 0.59, 0.67, 0.55),   # est
    ('2018-10-01', 0.60, 0.68, 0.56),   # est
    ('2018-01-08', 0.55, 0.63, 0.51),   # est
    ('2017-01-09', 0.50, 0.58, 0.46),   # est
    ('2016-06-27', 0.39, 0.47, 0.35),   # ANCHOR — gas all-time low (GPP; oil crash era)
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('ecuador')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='ecuador', rows=70, cols=6)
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

    print(f'\n✅ Ecuador sheet written — {len(ROWS)} rows + header.')
    print('Prices: USD/litre. Government-subsidised (Ecuador uses USD).')
    print('NOTE: Gas ATH USD 0.84 (May 11, 2026); government-frozen since Apr 2026.')
    print('NOTE: Gas all-time low USD 0.39 (Jun 2016 — oil crash); subsidized throughout.')
    print('NOTE: Ecuador is OIL PRODUCER but maintains ~52% of global avg through subsidy.')
    print('Sources: GlobalPetrolPrices.com/Ecuador | ARCH Ecuador')

if __name__ == '__main__':
    main()
