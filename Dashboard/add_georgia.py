"""
add_georgia.py
Creates/overwrites the Georgia sheet in the Google Sheet.
Prices are national average retail pump prices in Georgian Lari (GEL/litre).

Georgia fuel pricing structure:
  Georgia is NOT an EU member and has no domestic oil production.
  Fuel prices are fully market-driven; no government price caps.
  Georgia imports fuel primarily from Russia (via Black Sea), Azerbaijan,
  and international markets. It serves as a key transit corridor for
  Armenia's fuel supply.

  Grades tracked:
    AI-95 (RON 95) — standard petrol → 'regular'
    AI-98 (RON 98) — premium grade; est. as regular + GEL 0.30 → 'premium'
    Diesel (Дизელი) — standard auto diesel → 'diesel'

  NOTE: All rows are estimated. GlobalPetrolPrices.com tracks Georgia
    weekly. Confirmed anchors: Jun 20 2016 (min), Jul 18 2022 (max),
    Jun 2 2025 (1y ago), Mar 2 2026 (3m ago), May 4 2026 (1m ago),
    Jun 1 2026 (current). All other rows interpolated.
  NOTE: premium (AI-98) estimated as regular + GEL 0.30 throughout.

Confirmed data points (from GlobalPetrolPrices.com):
  Gasoline: min 1.79 GEL (20-Jun-2016); max 4.00 GEL (18-Jul-2022)
  Diesel:   min 1.49 GEL (20-Jun-2016); max 4.71 GEL (18-Jul-2022)
  Average (2016–2026): gas 2.76 GEL; diesel 2.80 GEL

GEL/USD rate context:
  2016: ~2.40 GEL/USD  |  2019: ~2.80 GEL/USD  |  2022: ~2.80 GEL/USD
  2023: ~2.65 GEL/USD  |  2024: ~2.70 GEL/USD  |  2026: ~2.66 GEL/USD
  (implied: 3.73 GEL at $1.40/L from GPP → ~2.66 GEL/USD)

Key price events:
  2016-06-20: All-time gasoline low 1.79 GEL/L; diesel low 1.49 GEL/L
  2018: Oil spike — gas peaked ~2.60 GEL/L
  2020: COVID low — gas ~1.90–2.10 GEL/L
  2022-07-18: All-time gasoline high 4.00 GEL/L; diesel high 4.71 GEL/L
    (Ukraine war + global energy crisis)
  2026-Mar–Jun: Hormuz crisis — diesel spiked from 3.13 to 4.18 GEL/L;
    gasoline from 3.12 to 3.73 GEL/L (below 2022 peak)

Currency: GEL (Georgian Lari) per litre.

Sources:
  GlobalPetrolPrices.com/Georgia (weekly; from Jun 2016)
  autotraveler.ru Georgia fuel price data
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
# Georgia national average retail pump prices (GEL/litre).
# regular = AI-95; premium = est. as regular + GEL 0.30;
# diesel = Дизელი standard auto diesel.
# ALL ROWS ESTIMATED — confirmed anchor points noted in comments.
# Recent 52 weeks estimated from 4 GPP anchor points.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Jun 2026 — Hormuz crisis elevated; diesel spiked more than gas ────────
    ('2026-06-01', 3.73, 4.03, 4.18),  # ANCHOR — GPP confirmed; premium est.
    ('2026-05-25', 3.72, 4.02, 4.20),  # est
    ('2026-05-18', 3.70, 4.00, 4.22),  # ANCHOR (1m ago GPP); gas confirmed; diesel confirmed
    ('2026-05-11', 3.68, 3.98, 4.25),  # est
    ('2026-05-04', 3.65, 3.95, 4.28),  # est
    ('2026-04-27', 3.62, 3.92, 4.30),  # est — Hormuz near peak
    ('2026-04-20', 3.60, 3.90, 4.32),  # est
    ('2026-04-13', 3.55, 3.85, 4.20),  # est
    ('2026-04-06', 3.45, 3.75, 4.00),  # est
    ('2026-03-30', 3.35, 3.65, 3.80),  # est — Hormuz crisis escalating
    ('2026-03-23', 3.25, 3.55, 3.60),  # est
    ('2026-03-16', 3.18, 3.48, 3.40),  # est
    ('2026-03-09', 3.14, 3.44, 3.22),  # est
    ('2026-03-02', 3.12, 3.42, 3.13),  # ANCHOR (3m ago GPP); gas & diesel confirmed
    ('2026-02-23', 3.10, 3.40, 3.10),  # est
    ('2026-02-16', 3.08, 3.38, 3.07),  # est
    ('2026-02-09', 3.06, 3.36, 3.04),  # est
    ('2026-02-02', 3.04, 3.34, 3.02),  # est
    ('2026-01-26', 3.02, 3.32, 3.00),  # est
    ('2026-01-19', 3.00, 3.30, 2.98),  # est
    ('2026-01-12', 2.98, 3.28, 2.96),  # est
    ('2026-01-05', 2.97, 3.27, 2.94),  # est
    ('2025-12-29', 2.96, 3.26, 2.93),  # est
    ('2025-12-22', 2.95, 3.25, 2.92),  # est
    ('2025-12-15', 2.95, 3.25, 2.92),  # est
    ('2025-12-08', 2.95, 3.25, 2.92),  # est
    ('2025-12-01', 2.96, 3.26, 2.93),  # est
    ('2025-11-24', 2.96, 3.26, 2.93),  # est
    ('2025-11-17', 2.96, 3.26, 2.93),  # est
    ('2025-11-10', 2.95, 3.25, 2.92),  # est
    ('2025-11-03', 2.95, 3.25, 2.91),  # est
    ('2025-10-27', 2.95, 3.25, 2.91),  # est
    ('2025-10-20', 2.94, 3.24, 2.90),  # est
    ('2025-10-13', 2.94, 3.24, 2.90),  # est
    ('2025-10-06', 2.94, 3.24, 2.90),  # est
    ('2025-09-29', 2.93, 3.23, 2.89),  # est
    ('2025-09-22', 2.93, 3.23, 2.89),  # est
    ('2025-09-15', 2.93, 3.23, 2.88),  # est
    ('2025-09-08', 2.92, 3.22, 2.87),  # est
    ('2025-09-01', 2.92, 3.22, 2.87),  # est
    ('2025-08-25', 2.92, 3.22, 2.86),  # est
    ('2025-08-18', 2.92, 3.22, 2.86),  # est
    ('2025-08-11', 2.92, 3.22, 2.85),  # est
    ('2025-08-04', 2.91, 3.21, 2.85),  # est
    ('2025-07-28', 2.91, 3.21, 2.85),  # est
    ('2025-07-21', 2.91, 3.21, 2.84),  # est
    ('2025-07-14', 2.91, 3.21, 2.84),  # est
    ('2025-07-07', 2.91, 3.21, 2.84),  # est
    ('2025-06-30', 2.91, 3.21, 2.83),  # est
    ('2025-06-23', 2.91, 3.21, 2.83),  # est
    ('2025-06-16', 2.91, 3.21, 2.83),  # est
    ('2025-06-09', 2.91, 3.21, 2.83),  # est
    ('2025-06-02', 2.91, 3.21, 2.83),  # ANCHOR (1y ago GPP); gas & diesel confirmed
    # ── Historical estimates ──────────────────────────────────────────────────
    ('2025-01-06', 2.85, 3.15, 2.78),  # est — Q1 2025
    ('2024-07-01', 2.75, 3.05, 2.72),  # est — mid-2024; stable period
    ('2024-01-08', 2.68, 2.98, 2.65),  # est
    ('2023-07-03', 2.80, 3.10, 2.75),  # est — post-Ukraine stabilisation
    ('2023-01-02', 2.85, 3.15, 2.80),  # est
    ('2022-07-18', 4.00, 4.30, 4.71),  # ANCHOR — all-time highs (GPP confirmed)
    ('2022-06-06', 3.80, 4.10, 4.50),  # est — near peak
    ('2022-01-03', 2.80, 3.10, 2.30),  # est — pre-Ukraine Jan 2022
    ('2021-01-04', 2.35, 2.65, 1.95),  # est — COVID recovery; GEL ~2.70/USD
    ('2020-05-04', 2.05, 2.35, 1.70),  # est — COVID low
    ('2020-01-06', 2.55, 2.85, 2.10),  # est — pre-COVID
    ('2019-01-07', 2.45, 2.75, 2.00),  # est — stable; GEL ~2.70/USD
    ('2018-10-01', 2.60, 2.90, 2.15),  # est — 2018 oil spike
    ('2018-01-08', 2.25, 2.55, 1.85),  # est
    ('2017-01-09', 2.10, 2.40, 1.70),  # est
    ('2016-06-20', 1.79, 2.09, 1.49),  # ANCHOR — all-time lows (GPP confirmed)
]

# ALL rows estimated (yellow). Confirmed GPP anchors: Jun 20 2016 (min),
# Jul 18 2022 (max), Jun 2 2025 (1y ago), Mar 2 2026 (3m ago),
# May 18/4 2026 (1m ago), Jun 1 2026 (current). All others interpolated.
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('georgia')
        print("Found existing Georgia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Georgia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='georgia', rows=120, cols=6)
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

    print(f'\n✅ Georgia sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: GEL/litre. National average retail pump price.')
    print('NOTE: premium (AI-98) estimated as regular + GEL 0.30 throughout.')
    print('NOTE: Confirmed GPP anchors: Jun 2016 (min), Jul 2022 (max), Jun 2025,')
    print('      Mar 2026, May 2026, Jun 2026 — all other rows interpolated.')
    print('NOTE: Hormuz crisis 2026 pushed diesel up 48% YoY (2.83→4.18 GEL/L).')
    print('Sources: GlobalPetrolPrices.com/Georgia (weekly from Jun 2016)')

if __name__ == '__main__':
    main()
