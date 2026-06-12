"""
add_nicaragua.py
Creates/overwrites the Nicaragua sheet in the Google Sheet.
Prices are government-fixed pump prices in Nicaraguan Córdoba (NIO/litre).

Nicaragua fuel pricing structure:
  Nicaragua operates a fully regulated fuel market. The Instituto
  Nicaragüense de Energía (INE) sets and announces fuel prices weekly,
  but prices rarely change — the government maintains price stability
  through subsidies and administrative controls.

  Since March 31, 2025, gasoline (95 octane) has been fixed at
  NIO 49.00 per litre. This price has remained unchanged through
  June 2026 despite the Hormuz crisis, demonstrating the government's
  commitment to price stability via subsidy.

  Grades tracked:
    Súper (RON 95) — standard petrol at pump → 'regular'
    Premium (RON 98) — est. as regular + NIO 3.50 → 'premium'
    Diesel — standard auto diesel → 'diesel'

  NOTE: All rows estimated. GPP confirmed anchors: May 2020 (min),
    Mar 2025 (max = current fixed), Jun 2026 (current = max).
  NOTE: premium (RON 98) estimated as regular + NIO 3.50 throughout.

NIO/USD rate context:
  2016: ~29 NIO/USD  |  2019: ~33 NIO/USD  |  2022: ~36 NIO/USD
  2026: ~36.6 NIO/USD (implied: 49.00 NIO at $1.34/L from GPP)
  NIO depreciates at ~5%/year against USD (managed crawling peg).

Key price events:
  2020-05-05: Gasoline all-time low NIO 23.87/L (COVID demand collapse)
  2020-05-11: Diesel all-time low (estimated similar range)
  2022: Ukraine war spike — gas reached ~40-45 NIO/L
  2025-03-31: Gas fixed at NIO 49.00/L — remains at this level through Jun 2026

Currency: NIO (Nicaraguan Córdoba) per litre.

Sources:
  GlobalPetrolPrices.com/Nicaragua (weekly; INE data)
  Instituto Nicaragüense de Energía (INE)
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
# Nicaragua INE official regulated pump prices (NIO/litre).
# regular = Súper 95; premium = est. as regular + NIO 3.50;
# diesel = standard auto diesel.
# ALL ROWS ESTIMATED — confirmed GPP anchors noted in comments.
# Prices are government-set; they change infrequently and hold at fixed levels.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2025–2026 — fixed at NIO 49.00 since March 2025 ──────────────────────
    ('2026-06-01', 49.00, 52.50, 47.50),  # ANCHOR — GPP confirmed; premium & diesel est.
    ('2026-03-01', 49.00, 52.50, 47.50),  # ANCHOR — GPP 3m ago (flat since Mar 2025)
    ('2025-12-01', 49.00, 52.50, 47.50),  # est — fixed price regime
    ('2025-09-01', 49.00, 52.50, 47.50),  # est
    ('2025-06-01', 49.00, 52.50, 47.50),  # ANCHOR — GPP 1y ago (flat)
    ('2025-03-31', 49.00, 52.50, 47.50),  # est — price set to 49.00 from this date
    # ── Historical estimates (before current fixed price) ─────────────────────
    ('2025-01-06', 47.50, 51.00, 45.80),  # est — approaching current level
    ('2024-07-01', 45.00, 48.50, 43.50),  # est
    ('2024-01-08', 44.00, 47.50, 42.50),  # est
    ('2023-07-03', 43.50, 47.00, 42.00),  # est
    ('2023-01-02', 43.00, 46.50, 41.50),  # est — post-Ukraine easing
    ('2022-07-04', 45.00, 48.50, 44.00),  # est — Ukraine war spike
    ('2022-01-03', 35.50, 39.00, 34.00),  # est — pre-Ukraine; NIO ~35/USD
    ('2021-01-04', 30.50, 34.00, 29.00),  # est — COVID recovery
    ('2020-05-05', 23.87, 27.37, 22.50),  # ANCHOR — gas all-time low (GPP); diesel est.
    ('2020-01-06', 33.00, 36.50, 31.50),  # est — pre-COVID
    ('2019-01-07', 32.00, 35.50, 30.50),  # est
    ('2018-10-01', 36.00, 39.50, 34.50),  # est — 2018 oil spike; NIO ~32/USD
    ('2018-01-08', 31.50, 35.00, 30.00),  # est
    ('2017-01-09', 29.50, 33.00, 28.00),  # est — NIO ~30/USD
    ('2016-06-27', 28.00, 31.50, 26.50),  # est — data start; NIO ~29/USD
]

# All rows estimated (yellow)
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('nicaragua')
        print("Found existing Nicaragua sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Nicaragua sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='nicaragua', rows=60, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Nicaragua sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: NIO/litre. INE government-regulated pump price.')
    print('NOTE: premium estimated as regular + NIO 3.50 throughout.')
    print('NOTE: Gas fixed at NIO 49.00 since March 31, 2025 (unchanged through Jun 2026).')
    print('NOTE: Gas all-time low NIO 23.87 (May 5, 2020 — COVID).')
    print('Sources: GlobalPetrolPrices.com/Nicaragua (weekly; INE data)')

if __name__ == '__main__':
    main()
