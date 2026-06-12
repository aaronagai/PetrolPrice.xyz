"""
add_honduras.py
Creates/overwrites the Honduras sheet in the Google Sheet.
Prices are national average retail pump prices in Honduran Lempira (HNL/litre).

Honduras fuel pricing structure:
  Honduras does not fix a government pump price for fuel but does use
  a price reference mechanism: the Secretaría de Energía, Recursos
  Naturales, Ambiente y Minas (MiAmbiente) / SERNA publishes a maximum
  reference price weekly. Actual pump prices are set by distributors
  within this band. GlobalPetrolPrices.com reports the official weekly
  reference price from government sources.

  Grades tracked:
    Superior (RON 95) — standard premium petrol → 'regular'
    Extra (RON 98)    — est. as regular + HNL 3.00 → 'premium'
    Diesel             — standard auto diesel → 'diesel'

  NOTE: Honduras also sells Regular (87 octane) which is cheaper than
    Superior. GPP tracks Superior (95) as the primary grade.
  NOTE: All rows estimated. GPP weekly anchors embedded in comments.
    Confirmed: Apr 2020 (min gas), May 2020 (min diesel), May 2026 (max gas),
    Apr 2026 (max diesel), Jun 2025 (1y ago), Mar 2026 (3m ago),
    May 2026 (1m ago), Jun 2026 (current).

HNL/USD rate context:
  2016: ~23 HNL/USD  |  2020: ~25 HNL/USD  |  2022: ~25 HNL/USD
  2024: ~25.5 HNL/USD  |  2026: ~26.5 HNL/USD (implied: 37.94 at $1.43/L)
  HNL depreciates slowly (~2–3%/year) against USD.

Key price events:
  2020-04-27: Gasoline all-time low HNL 17.34/L (COVID demand collapse)
  2020-05-18: Diesel all-time low HNL 13.96/L
  2022: Ukraine war spike — gas exceeded HNL 30/L
  2026-04-27: Diesel all-time high HNL 36.68/L (Hormuz crisis)
  2026-05-25: Gasoline all-time high HNL 38.26/L (Hormuz crisis)

Currency: HNL (Honduran Lempira) per litre.

Sources:
  GlobalPetrolPrices.com/Honduras (weekly from Jun 2016)
  Secretaría de Energía, Honduras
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
# Honduras national average pump prices (HNL/litre).
# regular = Superior 95; premium = est. as regular + HNL 3.00;
# diesel = standard auto diesel.
# ALL ROWS ESTIMATED — confirmed GPP anchors noted in comments.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Jun 2026 — near all-time highs from Hormuz crisis ────────────────────
    ('2026-06-01', 37.94, 40.94, 35.74),  # ANCHOR — GPP confirmed; premium est.
    ('2026-05-25', 38.26, 41.26, 36.00),  # ANCHOR — gas all-time high (GPP); diesel est.
    ('2026-05-18', 37.80, 40.80, 36.20),  # est
    ('2026-05-11', 37.20, 40.20, 36.40),  # est
    ('2026-05-04', 35.96, 38.96, 36.50),  # ANCHOR — GPP 1-month prior gas; diesel est.
    ('2026-04-27', 35.50, 38.50, 36.68),  # ANCHOR — diesel all-time high (GPP); gas est.
    ('2026-04-20', 35.00, 38.00, 36.50),  # est
    ('2026-04-13', 34.00, 37.00, 35.00),  # est
    ('2026-04-06', 32.50, 35.50, 33.00),  # est
    ('2026-03-30', 31.00, 34.00, 31.00),  # est — Hormuz spike building
    ('2026-03-23', 29.50, 32.50, 28.50),  # est
    ('2026-03-16', 28.50, 31.50, 26.00),  # est
    ('2026-03-09', 28.00, 31.00, 24.50),  # est
    ('2026-03-02', 27.80, 30.80, 23.60),  # ANCHOR (3m ago GPP); gas confirmed; diesel confirmed
    ('2026-02-23', 27.50, 30.50, 23.00),  # est
    ('2026-02-16', 27.20, 30.20, 22.50),  # est
    ('2026-02-09', 27.00, 30.00, 22.20),  # est
    ('2026-02-02', 26.80, 29.80, 22.00),  # est
    ('2026-01-26', 26.60, 29.60, 21.80),  # est
    ('2026-01-19', 26.50, 29.50, 21.70),  # est
    ('2026-01-12', 26.50, 29.50, 21.60),  # est
    ('2026-01-05', 26.50, 29.50, 21.50),  # est
    ('2025-12-29', 26.40, 29.40, 21.40),  # est
    ('2025-12-22', 26.40, 29.40, 21.40),  # est
    ('2025-12-15', 26.40, 29.40, 21.35),  # est
    ('2025-12-08', 26.40, 29.40, 21.30),  # est
    ('2025-12-01', 26.40, 29.40, 21.30),  # est
    ('2025-11-24', 26.40, 29.40, 21.25),  # est
    ('2025-11-17', 26.40, 29.40, 21.25),  # est
    ('2025-11-10', 26.40, 29.40, 21.25),  # est
    ('2025-11-03', 26.40, 29.40, 21.25),  # est
    ('2025-10-27', 26.40, 29.40, 21.25),  # est
    ('2025-10-20', 26.38, 29.38, 21.22),  # est
    ('2025-10-13', 26.38, 29.38, 21.20),  # est
    ('2025-10-06', 26.38, 29.38, 21.20),  # est
    ('2025-09-29', 26.37, 29.37, 21.18),  # est
    ('2025-09-22', 26.37, 29.37, 21.18),  # est
    ('2025-09-15', 26.37, 29.37, 21.18),  # est
    ('2025-09-08', 26.37, 29.37, 21.18),  # est
    ('2025-09-01', 26.37, 29.37, 21.18),  # est
    ('2025-08-25', 26.37, 29.37, 21.18),  # est
    ('2025-08-18', 26.37, 29.37, 21.18),  # est
    ('2025-08-11', 26.37, 29.37, 21.18),  # est
    ('2025-08-04', 26.37, 29.37, 21.18),  # est
    ('2025-07-28', 26.37, 29.37, 21.18),  # est
    ('2025-07-21', 26.37, 29.37, 21.18),  # est
    ('2025-07-14', 26.37, 29.37, 21.18),  # est
    ('2025-07-07', 26.37, 29.37, 21.18),  # est
    ('2025-06-30', 26.37, 29.37, 21.18),  # est
    ('2025-06-23', 26.37, 29.37, 21.18),  # est
    ('2025-06-16', 26.37, 29.37, 21.18),  # est
    ('2025-06-09', 26.37, 29.37, 21.18),  # est
    ('2025-06-02', 26.37, 29.37, 21.18),  # ANCHOR — GPP 1-year prior; gas & diesel confirmed
    # ── Historical estimates ──────────────────────────────────────────────────
    ('2025-01-06', 26.50, 29.50, 21.30),  # est — early 2025 stable
    ('2024-07-01', 26.20, 29.20, 20.80),  # est
    ('2024-01-08', 26.00, 29.00, 20.50),  # est
    ('2023-07-03', 26.50, 29.50, 21.00),  # est — post-2022 elevated
    ('2023-01-02', 28.00, 31.00, 22.50),  # est
    ('2022-07-04', 32.50, 35.50, 27.00),  # est — Ukraine war spike
    ('2022-01-03', 24.50, 27.50, 20.00),  # est — pre-Ukraine
    ('2021-01-04', 21.50, 24.50, 17.50),  # est — COVID recovery
    ('2020-05-18', 17.80, 20.80, 13.96),  # ANCHOR — diesel all-time low (GPP); gas est.
    ('2020-04-27', 17.34, 20.34, 14.50),  # ANCHOR — gas all-time low (GPP); diesel est.
    ('2020-01-06', 23.00, 26.00, 18.80),  # est — pre-COVID
    ('2019-01-07', 22.50, 25.50, 18.50),  # est
    ('2018-10-01', 25.00, 28.00, 21.00),  # est — 2018 oil spike
    ('2018-01-08', 22.00, 25.00, 18.00),  # est
    ('2017-01-09', 21.00, 24.00, 17.00),  # est
    ('2016-06-27', 20.50, 23.50, 16.50),  # est — data start (GPP average ~26.11; oil crash era)
]

# ALL rows estimated (yellow). Confirmed GPP anchors embedded in comments.
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('honduras')
        print("Found existing Honduras sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Honduras sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='honduras', rows=120, cols=6)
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

    print(f'\n✅ Honduras sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: HNL/litre. National weekly reference pump price.')
    print('NOTE: premium (Extra 98) estimated as regular + HNL 3.00 throughout.')
    print('NOTE: Hormuz crisis drove gas to all-time high HNL 38.26 (May 25 2026).')
    print('NOTE: Diesel hit all-time high HNL 36.68 (Apr 27 2026).')
    print('Sources: GlobalPetrolPrices.com/Honduras (weekly) | Secretaría de Energía')

if __name__ == '__main__':
    main()
