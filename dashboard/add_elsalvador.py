"""
add_elsalvador.py
Creates/overwrites the El Salvador sheet in the Google Sheet.
Prices are national average retail pump prices in US Dollar (USD/litre).

El Salvador fuel pricing structure:
  El Salvador adopted the US Dollar as its sole legal tender in January
  2001 (El Salvador Colón was retired). Fuel is priced in USD. In 2021,
  El Salvador also made Bitcoin (BTC) legal tender, but it is not
  meaningfully used in fuel transactions.

  Fuel prices are market-driven with no government price cap, though the
  government periodically subsidises fuel costs during price spikes (as it
  did during 2022). Prices are tracked weekly by the Ministerio de
  Economía / Organismo de Administración de Hidrocarburos.

  Grades tracked:
    Super (RON 95) — standard premium petrol → 'regular'
    Super Plus (RON 98) — est. as regular + USD 0.08 → 'premium'
    Diesel — standard auto diesel → 'diesel'

  NOTE: In El Salvador, "Super" (95 octane) is the most common grade;
    87 octane "Regular" also sold but priced lower. GPP tracks 95 octane.
  NOTE: All rows estimated. GPP confirmed anchors: Apr 2020 (min gas),
    Aug 2023 (max gas), Jun 2025 (1y ago), Mar 2026 (3m ago),
    May 2026 (1m ago), Jun 2026 (current).

Key price events:
  2020-04-27: Gasoline all-time low USD 0.53/L (COVID-19 demand collapse)
  2020-05-18: Diesel all-time low USD 0.46/L
  2022: Government subsidy applied amid Ukraine war price spike
  2023-08-28: Gasoline all-time high USD 1.31/L
  2023-10-02: Diesel all-time high USD 1.23/L
  2026-Jun: Hormuz crisis pushed gas back near all-time high (USD 1.25/L)

Currency: USD per litre.

Sources:
  GlobalPetrolPrices.com/El-Salvador (weekly from Jun 2016)
  Ministerio de Economía — Dirección de Hidrocarburos y Minas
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
# El Salvador national average pump prices (USD/litre).
# regular = Super 95; premium = est. as regular + USD 0.08;
# diesel = standard auto diesel.
# ALL ROWS ESTIMATED — confirmed GPP anchors noted in comments.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Jun 2026 — Hormuz crisis; near all-time high ──────────────────────────
    ('2026-06-01', 1.25, 1.33, 1.17),  # ANCHOR — GPP confirmed; premium est.
    ('2026-05-25', 1.25, 1.33, 1.17),  # est
    ('2026-05-18', 1.24, 1.32, 1.16),  # est
    ('2026-05-11', 1.23, 1.31, 1.16),  # est
    ('2026-05-04', 1.22, 1.30, 1.15),  # ANCHOR — GPP 1-month prior; diesel confirmed
    ('2026-04-27', 1.21, 1.29, 1.14),  # est
    ('2026-04-20', 1.20, 1.28, 1.13),  # est
    ('2026-04-13', 1.18, 1.26, 1.10),  # est
    ('2026-04-06', 1.15, 1.23, 1.06),  # est
    ('2026-03-30', 1.12, 1.20, 1.02),  # est — Hormuz crisis building
    ('2026-03-23', 1.08, 1.16, 0.99),  # est
    ('2026-03-16', 1.04, 1.12, 0.96),  # est
    ('2026-03-09', 1.02, 1.10, 0.94),  # est
    ('2026-03-02', 1.01, 1.09, 0.93),  # ANCHOR (3m ago GPP); gas confirmed; diesel confirmed
    ('2026-02-23', 1.01, 1.09, 0.93),  # est — flat pre-Hormuz
    ('2026-02-16', 1.01, 1.09, 0.92),  # est
    ('2026-02-09', 1.01, 1.09, 0.92),  # est
    ('2026-02-02', 1.01, 1.09, 0.91),  # est
    ('2026-01-26', 1.01, 1.09, 0.91),  # est
    ('2026-01-19', 1.01, 1.09, 0.91),  # est
    ('2026-01-12', 1.01, 1.09, 0.90),  # est
    ('2026-01-05', 1.01, 1.09, 0.90),  # est
    ('2025-12-29', 1.01, 1.09, 0.90),  # est
    ('2025-12-22', 1.01, 1.09, 0.90),  # est
    ('2025-12-15', 1.01, 1.09, 0.90),  # est
    ('2025-12-08', 1.01, 1.09, 0.89),  # est
    ('2025-12-01', 1.01, 1.09, 0.89),  # est
    ('2025-11-24', 1.01, 1.09, 0.89),  # est
    ('2025-11-17', 1.01, 1.09, 0.89),  # est
    ('2025-11-10', 1.01, 1.09, 0.89),  # est
    ('2025-11-03', 1.01, 1.09, 0.88),  # est
    ('2025-10-27', 1.01, 1.09, 0.88),  # est
    ('2025-10-20', 1.01, 1.09, 0.88),  # est
    ('2025-10-13', 1.01, 1.09, 0.88),  # est
    ('2025-10-06', 1.01, 1.09, 0.88),  # est
    ('2025-09-29', 1.01, 1.09, 0.87),  # est
    ('2025-09-22', 1.01, 1.09, 0.87),  # est
    ('2025-09-15', 1.01, 1.09, 0.87),  # est
    ('2025-09-08', 1.01, 1.09, 0.87),  # est
    ('2025-09-01', 1.01, 1.09, 0.87),  # est
    ('2025-08-25', 1.01, 1.09, 0.87),  # est
    ('2025-08-18', 1.01, 1.09, 0.87),  # est
    ('2025-08-11', 1.01, 1.09, 0.87),  # est
    ('2025-08-04', 1.01, 1.09, 0.87),  # est
    ('2025-07-28', 1.01, 1.09, 0.87),  # est
    ('2025-07-21', 1.01, 1.09, 0.87),  # est
    ('2025-07-14', 1.01, 1.09, 0.87),  # est
    ('2025-07-07', 1.01, 1.09, 0.87),  # est
    ('2025-06-30', 1.01, 1.09, 0.87),  # est
    ('2025-06-23', 1.01, 1.09, 0.87),  # est
    ('2025-06-16', 1.01, 1.09, 0.87),  # est
    ('2025-06-09', 1.01, 1.09, 0.87),  # est
    ('2025-06-02', 1.01, 1.09, 0.87),  # ANCHOR — GPP 1-year prior; diesel confirmed
    # ── Historical estimates ──────────────────────────────────────────────────
    ('2025-01-06', 1.03, 1.11, 0.88),  # est
    ('2024-07-01', 1.06, 1.14, 0.92),  # est — 2024 stable range
    ('2024-01-08', 1.08, 1.16, 0.94),  # est
    ('2023-10-02', 1.25, 1.33, 1.23),  # ANCHOR — diesel all-time high (GPP); gas est.
    ('2023-08-28', 1.31, 1.39, 1.20),  # ANCHOR — gasoline all-time high (GPP); diesel est.
    ('2023-01-02', 1.20, 1.28, 1.06),  # est — still elevated post-2022
    ('2022-06-06', 1.28, 1.36, 1.18),  # est — Ukraine war peak
    ('2022-01-03', 1.05, 1.13, 0.95),  # est — pre-Ukraine
    ('2021-01-04', 0.82, 0.90, 0.70),  # est — COVID recovery
    ('2020-05-18', 0.54, 0.62, 0.46),  # ANCHOR — diesel all-time low (GPP); gas est.
    ('2020-04-27', 0.53, 0.61, 0.47),  # ANCHOR — gasoline all-time low (GPP); diesel est.
    ('2020-01-06', 0.90, 0.98, 0.77),  # est — pre-COVID
    ('2019-01-07', 0.92, 1.00, 0.79),  # est
    ('2018-10-01', 1.12, 1.20, 0.98),  # est — oil spike peak
    ('2018-01-08', 0.92, 1.00, 0.80),  # est
    ('2017-01-09', 0.83, 0.91, 0.72),  # est
    ('2016-06-27', 0.76, 0.84, 0.65),  # est — data start (GPP); oil crash era
]

# ALL rows estimated (yellow). Confirmed GPP anchors: Apr 2020 (gas min),
# May 2020 (diesel min), Aug 2023 (gas max), Oct 2023 (diesel max),
# Jun 2025 (1y ago), Mar 2026 (3m ago), May 2026 (1m ago), Jun 2026 (current).
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('el_salvador')
        print("Found existing El Salvador sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new El Salvador sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='el_salvador', rows=120, cols=6)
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

    print(f'\n✅ El Salvador sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: USD/litre. National average pump price.')
    print('NOTE: El Salvador uses USD as sole legal tender (since Jan 2001).')
    print('NOTE: premium (Super Plus) estimated as regular + USD 0.08 throughout.')
    print('NOTE: Gasoline flat at $1.01/L from Jun 2025–Mar 2026, then Hormuz spike.')
    print('Sources: GlobalPetrolPrices.com/El-Salvador (weekly) | Ministerio de Economía')

if __name__ == '__main__':
    main()
