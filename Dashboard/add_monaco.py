"""
add_monaco.py
Creates/overwrites the Monaco sheet in the Google Sheet.
Prices are pump prices in Euro (EUR/litre).

Monaco fuel pricing:
  Monaco is a sovereign micro-state surrounded by France. It uses the
  Euro and has a customs union with France. Fuel prices in Monaco closely
  track French prices, typically within €0.02-0.05/L. Monaco has slightly
  lower fuel taxes than France (Monaco's own tax structure), making it a
  minor attraction for cross-border fuel purchases from Nice residents.

  Monaco is NOT covered by the EC Weekly Oil Bulletin. GlobalPetrolPrices
  may track Monaco; prices here are estimated from French EC Oil Bulletin
  data with a small downward adjustment (~EUR 0.05 below France).

  Grades tracked:
    Super 95 (E10) → 'regular'
    Super 98 (E5)  → premium; est. as regular + EUR 0.10 → 'premium'
    Diesel (GO)    → 'diesel'

  NOTE: All rows estimated based on French EC Oil Bulletin prices
    minus approximately EUR 0.05/L (lower Monaco tax).
  NOTE: France 2026 May 25: Euro 95 ~€1.85/L; Monaco est. ~€1.80/L.

Currency: EUR per litre.

Sources:
  French EC Oil Bulletin (proxy); GlobalPetrolPrices.com/Monaco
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
    # ── 2026 — Hormuz crisis (≈ France – EUR 0.05) ───────────────────────────
    ('2026-05-25', 1.800, 1.900, 1.890),  # est — France ~1.85, Monaco ~1.80
    ('2026-04-06', 1.840, 1.940, 2.000),  # est — Hormuz peak (France had ~1.89/2.05)
    ('2026-03-30', 1.840, 1.940, 2.000),  # est
    ('2026-01-05', 1.530, 1.630, 1.520),  # est — France ~1.58/1.57
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-06-02', 1.490, 1.590, 1.450),  # est — France avg ~1.54
    ('2025-01-06', 1.570, 1.670, 1.580),  # est
    # ── Historical ────────────────────────────────────────────────────────────
    ('2024-01-08', 1.640, 1.740, 1.680),  # est — France ~1.69
    ('2023-01-02', 1.700, 1.800, 1.740),  # est
    ('2022-07-04', 2.000, 2.100, 1.980),  # est — Ukraine war peak (France ~2.05)
    ('2022-01-03', 1.540, 1.640, 1.590),  # est
    ('2021-01-04', 1.250, 1.350, 1.170),  # est
    ('2020-05-04', 0.990, 1.090, 0.900),  # est — COVID low
    ('2019-01-07', 1.400, 1.500, 1.360),  # est
    ('2018-10-01', 1.590, 1.690, 1.520),  # est — 2018 oil spike
    ('2016-01-04', 1.010, 1.110, 0.970),  # est — post-oil crash
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('monaco')
        print("Found existing Monaco sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Monaco sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='monaco', rows=40, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1); time.sleep(wait)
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

    print(f'\n✅ Monaco sheet written — {len(ROWS)} rows + header.')
    print('Prices: EUR/litre. All values estimated (French EC Oil Bulletin – ~EUR 0.05).')
    print('Sources: French EC Oil Bulletin (proxy) | GlobalPetrolPrices.com/Monaco')

if __name__ == '__main__':
    main()
