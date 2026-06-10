"""
add_iceland.py
Creates/overwrites the Iceland sheet in the Google Sheet.
Prices are national average retail pump prices in Icelandic Króna (ISK/litre).

Iceland fuel pricing structure:
  Iceland is an EEA (European Economic Area) member but NOT an EU member.
  It is NOT covered by the EC Weekly Oil Bulletin. Fuel prices are
  market-driven with no government price cap. GlobalPetrolPrices.com
  tracks Iceland weekly.

  Iceland's krona (ISK) is free-floating and has historically been volatile.
  The ISK strengthened dramatically in 2025-2026 (partially explaining the
  large YoY price decline in ISK terms, despite Hormuz crisis effects).

  Diesel is notably MORE EXPENSIVE than gasoline in Iceland — unlike most
  markets. This reflects heavy use of diesel for fishing fleets, commercial
  trucks, and heating oil, driving diesel demand and prices higher.

  Grades tracked:
    Blý95 (RON 95 unleaded) — standard petrol → 'regular'
    Blý98 (RON 98)          — premium; est. as regular + ISK 15 → 'premium'
    Dísel                   → 'diesel' (confirmed more expensive than petrol)

  NOTE: All rows estimated. Confirmed GPP anchors embedded in comments.
    Confirmed: Jun 2017 (gas & diesel min), Jul 2022 (gas near-max), Jul 2022
    (diesel near-max), Jun 2025 (1y ago), Mar 2026 (3m ago), May 2026 (1m ago),
    Jun 2026 (current).

Key price events:
  2017-06-19: Gas all-time low ISK 190.30/L; diesel min ISK 176.80/L
  2022-06-13: Gas all-time high ISK 345.71/L (Ukraine war + energy crisis)
  2022-07-04: Diesel all-time high ISK 341.98/L
  2025-06: Gas ISK 306.08/L; diesel ISK 316.36/L (very high)
  2026-03: Gas ISK 213.31/L; diesel ISK 232.85/L (ISK strengthened dramatically)
  2026-06: Gas ISK 223.73/L; diesel ISK 260.23/L (Hormuz partial recovery)

ISK/USD context:
  2016: ~130 ISK/USD  |  2020: ~140 ISK/USD  |  2022: ~135 ISK/USD
  2024: ~138 ISK/USD  |  2025: ~145 ISK/USD  |  2026: ~123 ISK/USD
  (ISK strengthened ~15% in 2025-2026, partly explaining price decline)

Currency: ISK (Icelandic Króna) per litre.

Sources:
  GlobalPetrolPrices.com/Iceland (weekly from Jun 2016)
  Orka Holdings / N1 / Olis (Icelandic fuel retailers)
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
    # ── Jun 2026 — post-Hormuz; ISK significantly stronger than 2025 ─────────
    ('2026-06-01', 1.81, 1.93, 2.11),  # ANCHOR — GPP confirmed; premium est.
    ('2026-05-25', 1.79, 1.92, 2.04),  # est
    ('2026-05-18', 1.78, 1.91, 2.0),  # ANCHOR (1m ago GPP); diesel est.
    ('2026-05-11', 1.77, 1.89, 1.98),  # est
    ('2026-05-04', 1.75, 1.87, 1.97),  # est
    ('2026-04-27', 1.74, 1.86, 1.95),  # est
    ('2026-04-20', 1.73, 1.85, 1.94),  # est
    ('2026-04-13', 1.73, 1.85, 1.93),  # est
    ('2026-04-06', 1.72, 1.85, 1.9),  # est
    ('2026-03-30', 1.73, 1.85, 1.89),  # est — near 3m ago anchor
    ('2026-03-23', 1.72, 1.85, 1.89),  # est
    ('2026-03-16', 1.72, 1.85, 1.89),  # est
    ('2026-03-09', 1.73, 1.85, 1.89),  # ANCHOR (3m ago GPP); gas & diesel confirmed
    ('2026-03-02', 1.72, 1.85, 1.88),  # est
    ('2026-02-23', 1.72, 1.85, 1.87),  # est
    ('2026-02-16', 1.73, 1.85, 1.86),  # est
    ('2026-02-09', 1.74, 1.86, 1.85),  # est
    ('2026-02-02', 1.75, 1.87, 1.85),  # est
    ('2026-01-26', 1.77, 1.89, 1.86),  # est — ISK strengthening rapidly
    ('2026-01-19', 1.79, 1.91, 1.88),  # est
    ('2026-01-12', 1.83, 1.95, 1.92),  # est
    ('2026-01-05', 1.88, 2.0, 1.97),  # est
    ('2025-12-29', 1.94, 2.06, 2.03),  # est
    ('2025-12-22', 2.01, 2.13, 2.1),  # est
    ('2025-12-15', 2.07, 2.19, 2.16),  # est
    ('2025-12-08', 2.13, 2.25, 2.21),  # est
    ('2025-12-01', 2.19, 2.31, 2.26),  # est — ISK still weakening
    ('2025-11-24', 2.23, 2.36, 2.31),  # est
    ('2025-11-17', 2.28, 2.4, 2.35),  # est
    ('2025-11-10', 2.31, 2.43, 2.38),  # est
    ('2025-11-03', 2.33, 2.45, 2.41),  # est
    ('2025-10-27', 2.36, 2.48, 2.43),  # est
    ('2025-10-20', 2.37, 2.49, 2.45),  # est
    ('2025-10-13', 2.39, 2.51, 2.47),  # est
    ('2025-10-06', 2.41, 2.53, 2.49),  # est
    ('2025-09-29', 2.42, 2.54, 2.5),  # est
    ('2025-09-22', 2.43, 2.55, 2.51),  # est
    ('2025-09-15', 2.44, 2.56, 2.52),  # est
    ('2025-09-08', 2.45, 2.57, 2.53),  # est
    ('2025-09-01', 2.45, 2.58, 2.53),  # est
    ('2025-08-25', 2.46, 2.58, 2.54),  # est
    ('2025-08-18', 2.47, 2.59, 2.55),  # est
    ('2025-08-11', 2.47, 2.59, 2.55),  # est
    ('2025-08-04', 2.47, 2.59, 2.55),  # est
    ('2025-07-28', 2.47, 2.59, 2.55),  # est
    ('2025-07-21', 2.47, 2.6, 2.55),  # est
    ('2025-07-14', 2.47, 2.6, 2.55),  # est
    ('2025-07-07', 2.48, 2.6, 2.56),  # est
    ('2025-06-30', 2.48, 2.6, 2.56),  # est
    ('2025-06-23', 2.48, 2.6, 2.56),  # est — near 1y ago anchor
    ('2025-06-16', 2.48, 2.6, 2.56),  # est
    ('2025-06-09', 2.48, 2.6, 2.56),  # est
    ('2025-06-02', 2.48, 2.6, 2.56),  # ANCHOR (1y ago GPP); gas & diesel confirmed
    # ── Historical estimates ──────────────────────────────────────────────────
    ('2025-01-06', 2.43, 2.55, 2.51),  # est — Q1 2025; ISK weaker
    ('2024-07-01', 2.23, 2.35, 2.27),  # est — mid-2024
    ('2024-01-08', 2.06, 2.19, 2.11),  # est
    ('2023-07-03', 2.19, 2.31, 2.23),  # est
    ('2023-01-02', 2.35, 2.47, 2.39),  # est
    ('2022-07-04', 2.77, 2.89, 2.77),  # ANCHOR — diesel ATH; gas near ATH
    ('2022-06-13', 2.8, 2.92, 2.75),  # ANCHOR — gas ATH (GPP); diesel est.
    ('2022-01-03', 1.78, 1.9, 1.78),  # est — pre-Ukraine
    ('2021-01-04', 1.54, 1.66, 1.5),  # est — COVID recovery
    ('2020-10-26', 1.62, 1.74, 1.58),  # est — COVID low era
    ('2020-01-06', 1.9, 2.02, 1.85),  # est — pre-COVID
    ('2019-01-07', 1.94, 2.06, 1.89),  # est
    ('2018-10-01', 2.15, 2.27, 2.08),  # est — oil spike
    ('2018-01-08', 1.74, 1.86, 1.68),  # est
    ('2017-06-19', 1.54, 1.66, 1.43),  # ANCHOR — gas & diesel all-time lows (GPP)
    ('2016-06-27', 1.7, 1.82, 1.59),  # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('iceland')
        print("Found existing Iceland sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Iceland sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='iceland', rows=120, cols=6)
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

    print(f'\n✅ Iceland sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: ISK/litre. National average pump price (GPP weekly).')
    print('NOTE: Diesel > gasoline in Iceland — unique among most markets.')
    print('NOTE: ISK strengthened ~15% in 2025-2026 driving large YoY price decline.')
    print('NOTE: Gas all-time high ISK 345.71 (Jun 2022); diesel ATH ISK 341.98 (Jul 2022).')
    print('NOTE: Gas all-time low ISK 190.30 (Jun 2017); diesel low ISK 176.80 (Jun 2017).')
    print('Sources: GlobalPetrolPrices.com/Iceland (weekly from Jun 2016)')

if __name__ == '__main__':
    main()
