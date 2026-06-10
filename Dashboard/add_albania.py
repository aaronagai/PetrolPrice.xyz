"""
add_albania.py
Creates/overwrites the Albania sheet in the Google Sheet.
Prices are national average pump prices in Albanian Lek (ALL/litre).

Albania fuel pricing:
  Albania uses the Albanian Lek (ALL), which floats against EUR/USD.
  ALL/EUR has ranged approximately 90–115 ALL/EUR; approximately
  94–97 ALL/EUR in 2026 (implied: 173 ALL/L at $2.108/L with EUR/USD ~1.15).

  Albania imports all fuel; prices are market-driven with no government
  price cap. Albania has among the highest fuel prices in the Balkans
  in USD/EUR terms, reflecting:
  - High fuel taxes (large fiscal revenue source)
  - Remote mountainous terrain (high distribution costs)
  - Limited retail competition

  Grades tracked:
    Benzinë 95 (RON 95) — standard petrol → 'regular'
    Benzinë 98 (RON 98) — premium; est. as regular + ALL 15 → 'premium'
    Naftë (Diesel)      → 'diesel' (est. as regular × 0.95)

  NOTE: All rows estimated. GPP Jun 2026 anchor: gasoline 173 ALL/L confirmed.
    No historical min/max provided by GPP. Historical values estimated from
    ALL/EUR rate and international oil price trends.

Currency: ALL (Albanian Lek) per litre.

Sources:
  GlobalPetrolPrices.com/Albania (monthly updates)
  AKEP / Albanian fuel market data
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
    # ── 2026 — Hormuz crisis; Albania near historic highs ────────────────────
    ('2026-06-01', 173, 188, 164),  # ANCHOR — GPP confirmed gas; diesel & premium est.
    ('2026-03-01', 165, 180, 157),  # est — Hormuz building
    ('2026-01-01', 158, 173, 150),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-06-01', 152, 167, 144),  # est
    ('2025-01-06', 150, 165, 143),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 148, 163, 141),  # est
    ('2024-01-08', 150, 165, 143),  # est
    ('2023-07-03', 155, 170, 147),  # est
    ('2023-01-02', 160, 175, 152),  # est
    ('2022-07-04', 172, 187, 163),  # est — Ukraine war peak; ALL ~110/EUR
    ('2022-01-03', 140, 155, 133),  # est — pre-Ukraine
    ('2021-01-04', 118, 133, 112),  # est — COVID recovery
    ('2020-05-04',  85, 100,  81),  # est — COVID low
    ('2020-01-06', 120, 135, 114),  # est — pre-COVID
    ('2019-01-07', 118, 133, 112),  # est
    ('2018-10-01', 135, 150, 128),  # est — 2018 oil spike
    ('2018-01-08', 118, 133, 112),  # est
    ('2017-01-09', 110, 125, 105),  # est
    ('2016-01-04', 100, 115,  95),  # est — post oil-crash; ALL ~130/USD
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('albania')
        print("Found existing Albania sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Albania sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='albania', rows=50, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1)
                    print(f"  Rate limited — waiting {wait}s...")
                    time.sleep(wait)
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

    print(f'\n✅ Albania sheet written — {len(ROWS)} rows + header.')
    print('Prices: ALL/litre. National average pump price.')
    print('NOTE: Jun 2026 gasoline (173 ALL/L) confirmed from GPP; diesel & premium estimated.')
    print('NOTE: premium estimated as regular + ALL 15 throughout.')
    print('NOTE: Albania has high fuel prices for Balkans due to taxes + terrain + limited competition.')
    print('Sources: GlobalPetrolPrices.com/Albania (monthly)')

if __name__ == '__main__':
    main()
