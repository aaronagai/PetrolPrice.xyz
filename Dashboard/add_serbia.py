"""
add_serbia.py
Creates/overwrites the Serbia sheet in the Google Sheet.
Prices are national average pump prices in Serbian Dinar (RSD/litre).

Serbia fuel pricing structure:
  Serbia uses the Serbian Dinar (RSD). Fuel prices are market-driven.
  The Energy Agency of the Republic of Serbia (AERS) monitors prices;
  the government occasionally intervenes with maximum price directives
  during acute crises but does not maintain permanent price controls.

  RSD/USD is approximately 100-110 RSD/USD (with EUR/USD fluctuations
  affecting the implied rate since EUR/RSD ≈ 117 RSD/EUR is more stable).

  NOTE: Serbia's diesel (222 RSD/L) is significantly MORE expensive than
    gasoline (196 RSD/L) — consistent with Balkan/Eastern European pattern
    where diesel premiums increased post-2022 Ukraine war.

  Grades tracked:
    BMB95 (RON 95 unleaded) — standard petrol → 'regular'
    BMB98 (RON 98)          — premium; est. as regular + RSD 15 → 'premium'
    Dizel (Diesel)          → 'diesel' (ATH near Jun 2026)

  NOTE: All rows estimated. Confirmed GPP weekly anchors embedded.

Key price events:
  2020-05-11: Gas all-time low RSD 123.40/L (COVID)
  2020-05-18: Diesel all-time low RSD 131.90/L (COVID)
  2022-07-04: Gas all-time high RSD 205.00/L (Ukraine war)
  2026-05-25: Diesel all-time high RSD 225.00/L (Hormuz crisis)
  2026-06-01: Gas RSD 196.00/L; diesel RSD 222.00/L

Currency: RSD (Serbian Dinar) per litre.
EUR/RSD ≈ 117 (de facto managed; EUR/RSD relatively stable).

Sources:
  GlobalPetrolPrices.com/Serbia (weekly from Jun 2016)
  AERS — Energy Agency of the Republic of Serbia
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
    # ── Jun 2026 — near all-time highs; diesel at ATH ────────────────────────
    ('2026-06-01', 196, 211, 222),  # ANCHOR — GPP confirmed; premium est.
    ('2026-05-25', 194, 209, 225),  # ANCHOR — diesel ATH (GPP); gas & premium est.
    ('2026-05-18', 193, 208, 224),  # est
    ('2026-05-11', 193, 208, 222),  # est
    ('2026-05-04', 191, 206, 221),  # ANCHOR (1m ago GPP gas); diesel est.
    ('2026-04-27', 190, 205, 220),  # est
    ('2026-04-20', 189, 204, 218),  # est
    ('2026-04-13', 188, 203, 215),  # est
    ('2026-04-06', 187, 202, 212),  # est
    ('2026-03-30', 186, 201, 210),  # est
    ('2026-03-23', 185, 200, 208),  # est
    ('2026-03-16', 185, 200, 207),  # est
    ('2026-03-09', 184, 199, 203),  # ANCHOR (3m ago GPP gas); diesel est.
    ('2026-03-02', 183, 198, 202),  # est
    ('2026-02-23', 182, 197, 201),  # est
    ('2026-02-16', 181, 196, 200),  # est
    ('2026-02-09', 180, 195, 199),  # est
    ('2026-02-02', 180, 195, 199),  # est
    ('2026-01-26', 180, 195, 198),  # est
    ('2026-01-19', 179, 194, 197),  # est
    ('2026-01-12', 179, 194, 197),  # est
    ('2026-01-05', 179, 194, 196),  # est
    ('2025-12-29', 178, 193, 195),  # est
    ('2025-12-22', 178, 193, 195),  # est
    ('2025-12-15', 178, 193, 194),  # est
    ('2025-12-08', 178, 193, 194),  # est
    ('2025-12-01', 178, 193, 194),  # est
    ('2025-11-24', 178, 193, 193),  # est
    ('2025-11-17', 177, 192, 192),  # est
    ('2025-11-10', 177, 192, 192),  # est
    ('2025-11-03', 177, 192, 192),  # est
    ('2025-10-27', 177, 192, 191),  # est
    ('2025-10-20', 177, 192, 191),  # est
    ('2025-10-13', 177, 192, 191),  # est
    ('2025-10-06', 177, 192, 191),  # est
    ('2025-09-29', 177, 192, 190),  # est
    ('2025-09-22', 177, 192, 190),  # est
    ('2025-09-15', 177, 192, 190),  # est
    ('2025-09-08', 177, 192, 190),  # est
    ('2025-09-01', 177, 192, 189),  # est
    ('2025-08-25', 177, 192, 188),  # est
    ('2025-08-18', 177, 192, 188),  # est
    ('2025-08-11', 177, 192, 188),  # est
    ('2025-08-04', 177, 192, 188),  # est
    ('2025-07-28', 177, 192, 188),  # est
    ('2025-07-21', 177, 192, 188),  # est
    ('2025-07-14', 177, 192, 187),  # est
    ('2025-07-07', 177, 192, 187),  # est
    ('2025-06-30', 177, 192, 187),  # est
    ('2025-06-23', 177, 192, 187),  # est
    ('2025-06-16', 177, 192, 187),  # est
    ('2025-06-09', 177, 192, 187),  # est
    ('2025-06-02', 177, 192, 187),  # ANCHOR (1y ago GPP gas); diesel est.
    # ── Historical estimates ──────────────────────────────────────────────────
    ('2025-01-06', 174, 189, 184),  # est
    ('2024-07-01', 170, 185, 180),  # est
    ('2024-01-08', 165, 180, 175),  # est
    ('2023-07-03', 162, 177, 172),  # est
    ('2023-01-02', 166, 181, 178),  # est
    ('2022-07-04', 205, 220, 210),  # ANCHOR — gas ATH (GPP); diesel est.
    ('2022-01-03', 147, 162, 152),  # est
    ('2021-01-04', 134, 149, 138),  # est — COVID recovery
    ('2020-05-18', 130, 145, 132),  # ANCHOR — diesel min (GPP); gas est.
    ('2020-05-11', 123, 138, 135),  # ANCHOR — gas min (GPP); diesel est.
    ('2020-01-06', 152, 167, 155),  # est — pre-COVID
    ('2019-01-07', 152, 167, 156),  # est
    ('2018-10-01', 172, 187, 175),  # est — 2018 oil spike
    ('2018-01-08', 148, 163, 150),  # est
    ('2017-01-09', 140, 155, 143),  # est; avg 161.34 gas, 174.01 diesel
    ('2016-06-27', 145, 160, 148),  # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('serbia')
        print("Found existing Serbia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Serbia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='serbia', rows=120, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Serbia sheet written — {len(ROWS)} rows + header.')
    print('Prices: RSD/litre. National average pump price (AERS monitored).')
    print('NOTE: premium (BMB98) estimated as regular + RSD 15 throughout.')
    print('NOTE: Diesel ATH RSD 225 (May 25, 2026); gas ATH RSD 205 (Jul 4, 2022).')
    print('NOTE: Diesel > gasoline in Serbia — post-2022 diesel premium pattern.')
    print('Sources: GlobalPetrolPrices.com/Serbia (weekly) | AERS Serbia')

if __name__ == '__main__':
    main()
