"""
add_saintlucia.py
Creates/overwrites the Saint Lucia sheet in the Google Sheet.
Prices are government-regulated pump prices in East Caribbean Dollar (XCD/litre).

Saint Lucia fuel pricing structure:
  Saint Lucia uses the East Caribbean Dollar (XCD), permanently pegged at
  2.70 XCD per USD. Fuel prices are regulated by the Government of Saint
  Lucia and updated infrequently. The price data shows a "long flat line"
  per GPP, indicating government-fixed pricing.

  Notably, gasoline and diesel are priced identically in Saint Lucia
  (both at XCD 3.52/L as of June 2026). Both have been flat for 3+ months.

  Grades tracked:
    Unleaded 95 (regular petrol) → 'regular'
    Premium (est. regular + XCD 0.15) → 'premium'
    Diesel → 'diesel' (same government-set price as gasoline)

  NOTE: All rows estimated. Confirmed GPP anchors:
    Gas: min XCD 2.39 (Jan 2, 2017), max XCD 3.95 (Jun 13, 2022), avg 3.20
    Diesel: min XCD 2.27 (Oct 10, 2016), max XCD 3.95 (Jun 13, 2022), avg 3.13
    Current (Jun 2026): gas = diesel = XCD 3.52/L; flat for 3+ months.
    1-year ago: XCD 3.63 (gas declined 3.0% YoY — unusual).

Currency: XCD (East Caribbean Dollar) per litre; 2.70 XCD = 1 USD (fixed).

Sources:
  GlobalPetrolPrices.com/Saint-Lucia (weekly from Jun 2016)
  Government of Saint Lucia — Petroleum Unit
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

# ── Data (latest first) ────────────────────────────────────────────────────────
# Saint Lucia government-regulated pump prices (XCD/litre).
# regular = Unleaded 95; premium = est. as regular + XCD 0.15;
# diesel = government-set (same price as gasoline in Saint Lucia).
# ALL ROWS ESTIMATED — confirmed GPP anchors noted in comments.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2026 — fixed by government; flat for 3+ months ────────────────────────
    ('2026-06-01', 3.52, 3.67, 3.52),  # ANCHOR — GPP confirmed; gas=diesel; premium est.
    ('2026-03-01', 3.52, 3.67, 3.52),  # est — flat (government-set)
    ('2026-01-01', 3.52, 3.67, 3.52),  # est — flat
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-09-01', 3.63, 3.78, 3.63),  # est — near 1y ago level
    ('2025-06-01', 3.63, 3.78, 3.63),  # ANCHOR — GPP 1y ago (Jun 2025); gas & diesel confirmed
    ('2025-01-01', 3.63, 3.78, 3.63),  # est — flat pre-reduction
    # ── Historical estimates ──────────────────────────────────────────────────
    ('2024-07-01', 3.63, 3.78, 3.60),  # est
    ('2024-01-08', 3.63, 3.78, 3.58),  # est
    ('2023-07-03', 3.70, 3.85, 3.65),  # est — post-2022 peak declining
    ('2023-01-02', 3.80, 3.95, 3.75),  # est
    ('2022-06-13', 3.95, 4.10, 3.95),  # ANCHOR — gas & diesel all-time high (GPP); premium est.
    ('2022-01-03', 3.30, 3.45, 3.25),  # est — pre-peak
    ('2021-01-04', 2.80, 2.95, 2.75),  # est — COVID recovery
    ('2020-05-04', 2.50, 2.65, 2.40),  # est — COVID low
    ('2020-01-06', 3.00, 3.15, 2.95),  # est
    ('2019-01-07', 3.00, 3.15, 2.95),  # est
    ('2018-10-01', 3.25, 3.40, 3.20),  # est — 2018 oil spike
    ('2018-01-08', 2.85, 3.00, 2.80),  # est
    ('2017-01-02', 2.39, 2.54, 2.30),  # ANCHOR — gas all-time low (GPP); diesel est.
    ('2016-10-10', 2.55, 2.70, 2.27),  # ANCHOR — diesel all-time low (GPP); gas est.
    ('2016-06-27', 2.60, 2.75, 2.35),  # est — data start
]

# All rows estimated (yellow)
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('saint_lucia')
        print("Found existing Saint Lucia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Saint Lucia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='saint_lucia', rows=60, cols=6)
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

    print(f'\n✅ Saint Lucia sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: XCD/litre. Government-regulated (2.70 XCD = 1 USD, fixed).')
    print('NOTE: premium estimated as regular + XCD 0.15 throughout.')
    print('NOTE: Gasoline = diesel (same government price) — both flat at 3.52 XCD/L.')
    print('NOTE: Prices declined 3% YoY (3.63→3.52 XCD) despite Hormuz crisis.')
    print('Sources: GlobalPetrolPrices.com/Saint-Lucia | Government of Saint Lucia')

if __name__ == '__main__':
    main()
