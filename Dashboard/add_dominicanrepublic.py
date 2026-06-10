"""
add_dominicanrepublic.py
Creates/overwrites the Dominican Republic sheet in the Google Sheet.
Prices are national average pump prices in Dominican Peso (DOP/litre).

Dominican Republic fuel pricing structure:
  The Dominican Republic regulates fuel prices via the Ministerio de
  Industria, Comercio y Mipymes (MICM), which publishes maximum pump
  prices weekly (every Friday for the following week). Prices track
  international crude oil (Brent + WTI) closely.

  DOP/USD has been relatively stable (~53–58 DOP/USD range since 2018),
  depreciating slowly. Implied rate Jun 2026: 88.52 / 1.53 = 57.8 DOP/USD.

  Grades tracked:
    Gasolina Premium (RON 95) — standard premium petrol → 'regular'
    Gasolina Regular (RON 87) — regular grade; cheaper → NOT tracked here
    Gas Natural Vehicular (GNV) — not tracked
    Diesel (Gasoil Regular)   → 'diesel'
    premium = est. as regular + DOP 5 (Super grade if available)

  NOTE: The MICM labels "Premium" as 95 octane and "Regular" as 87 octane.
    This script uses 'regular' for the 95-octane grade (GPP reference grade).
  NOTE: All rows estimated. Confirmed GPP weekly anchors embedded.

Key price events:
  2020-04-27: Gasoline all-time low DOP 43.06/L (COVID demand collapse)
  2020-05-04: Diesel all-time low DOP 27.90/L (COVID)
  2026-06-01: BOTH gasoline (88.52) and diesel (68.63) at all-time highs
    (Hormuz crisis — Dominican Republic reached new peaks)

Currency: DOP (Dominican Peso) per litre.

Sources:
  GlobalPetrolPrices.com/Dominican-Republic (weekly; MICM data from Jun 2016)
  Ministerio de Industria, Comercio y Mipymes (MICM), Dominican Republic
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
# Dominican Republic MICM regulated pump prices (DOP/litre).
# regular = Gasolina Premium 95; premium = est. regular + DOP 5;
# diesel = Gasoil Regular (standard auto diesel).
# ALL ROWS ESTIMATED — confirmed GPP anchors noted in comments.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Jun 2026 — ALL-TIME HIGHS for both gasoline and diesel (Hormuz crisis) ─
    ('2026-06-01', 88.52, 93.52, 68.63),  # ANCHOR — GPP confirmed; all-time highs; premium est.
    ('2026-05-25', 87.00, 92.00, 67.50),  # est
    ('2026-05-18', 86.00, 91.00, 67.00),  # est
    ('2026-05-11', 85.00, 90.00, 66.00),  # est
    ('2026-05-04', 82.98, 87.98, 65.20),  # ANCHOR — GPP 1-month prior; gas & diesel confirmed
    ('2026-04-27', 82.00, 87.00, 64.00),  # est
    ('2026-04-20', 81.00, 86.00, 63.00),  # est
    ('2026-04-13', 80.00, 85.00, 62.00),  # est
    ('2026-04-06', 79.00, 84.00, 61.00),  # est
    ('2026-03-30', 78.50, 83.50, 60.50),  # est — Hormuz spike building
    ('2026-03-23', 78.00, 83.00, 60.00),  # est
    ('2026-03-16', 77.50, 82.50, 59.80),  # est
    ('2026-03-09', 77.00, 82.00, 59.50),  # est
    ('2026-03-02', 76.64, 81.64, 59.39),  # ANCHOR — GPP 3-month prior; gas & diesel confirmed
    ('2026-02-23', 77.00, 82.00, 59.20),  # est
    ('2026-02-16', 77.00, 82.00, 59.00),  # est
    ('2026-02-09', 77.00, 82.00, 58.80),  # est
    ('2026-02-02', 77.00, 82.00, 58.70),  # est
    ('2026-01-26', 77.00, 82.00, 58.60),  # est
    ('2026-01-19', 77.00, 82.00, 58.60),  # est
    ('2026-01-12', 77.00, 82.00, 58.60),  # est
    ('2026-01-05', 77.00, 82.00, 58.60),  # est
    ('2025-12-29', 77.00, 82.00, 58.60),  # est
    ('2025-12-22', 77.00, 82.00, 58.60),  # est
    ('2025-12-15', 77.00, 82.00, 58.60),  # est
    ('2025-12-08', 77.00, 82.00, 58.60),  # est
    ('2025-12-01', 77.00, 82.00, 58.60),  # est
    ('2025-11-24', 76.80, 81.80, 58.50),  # est
    ('2025-11-17', 76.80, 81.80, 58.50),  # est
    ('2025-11-10', 76.80, 81.80, 58.54),  # est — near 1y ago
    ('2025-11-03', 76.70, 81.70, 58.54),  # est
    ('2025-10-27', 76.70, 81.70, 58.54),  # est
    ('2025-10-20', 76.64, 81.64, 58.54),  # est
    ('2025-10-13', 76.64, 81.64, 58.54),  # est
    ('2025-10-06', 76.64, 81.64, 58.54),  # est
    ('2025-09-29', 76.64, 81.64, 58.54),  # est
    ('2025-09-22', 76.64, 81.64, 58.54),  # est
    ('2025-09-15', 76.64, 81.64, 58.54),  # est
    ('2025-09-08', 76.64, 81.64, 58.54),  # est
    ('2025-09-01', 76.64, 81.64, 58.54),  # est
    ('2025-08-25', 76.64, 81.64, 58.54),  # est
    ('2025-08-18', 76.64, 81.64, 58.54),  # est
    ('2025-08-11', 76.64, 81.64, 58.54),  # est
    ('2025-08-04', 76.64, 81.64, 58.54),  # est
    ('2025-07-28', 76.64, 81.64, 58.54),  # est
    ('2025-07-21', 76.64, 81.64, 58.54),  # est
    ('2025-07-14', 76.64, 81.64, 58.54),  # est
    ('2025-07-07', 76.64, 81.64, 58.54),  # est
    ('2025-06-30', 76.64, 81.64, 58.54),  # est
    ('2025-06-23', 76.64, 81.64, 58.54),  # est
    ('2025-06-16', 76.64, 81.64, 58.54),  # est
    ('2025-06-09', 76.64, 81.64, 58.54),  # est
    ('2025-06-02', 76.64, 81.64, 58.54),  # ANCHOR — GPP 1-year prior; gas & diesel confirmed
    # ── Historical estimates ──────────────────────────────────────────────────
    ('2025-01-06', 76.00, 81.00, 57.80),  # est
    ('2024-07-01', 75.00, 80.00, 57.00),  # est
    ('2024-01-08', 74.00, 79.00, 55.00),  # est
    ('2023-07-03', 72.00, 77.00, 53.00),  # est
    ('2023-01-02', 74.00, 79.00, 55.00),  # est — post-2022 elevated
    ('2022-07-04', 78.00, 83.00, 62.00),  # est — Ukraine war peak
    ('2022-01-03', 63.00, 68.00, 47.00),  # est — pre-Ukraine
    ('2021-01-04', 55.00, 60.00, 40.00),  # est — COVID recovery
    ('2020-05-04', 43.06, 48.06, 27.90),  # ANCHOR — GPP minimums (gas & diesel); premium est.
    ('2020-01-06', 58.00, 63.00, 43.00),  # est — pre-COVID
    ('2019-01-07', 57.00, 62.00, 42.00),  # est — DOP ~52/USD
    ('2018-10-01', 65.00, 70.00, 49.00),  # est — oil spike
    ('2018-01-08', 58.00, 63.00, 43.00),  # est
    ('2017-01-09', 52.00, 57.00, 38.00),  # est
    ('2016-06-27', 48.00, 53.00, 35.00),  # est — data start; avg ~67.21 gas, ~50.71 diesel
]

# ALL rows estimated (yellow). Confirmed anchors: Apr 2020 (gas & diesel min),
# Jun 2025 (1y ago), Mar 2026 (3m ago), May 2026 (1m ago), Jun 2026 (current = ATH).
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('dominican_republic')
        print("Found existing Dominican Republic sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Dominican Republic sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='dominican_republic', rows=120, cols=6)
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

    print(f'\n✅ Dominican Republic sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: DOP/litre. MICM regulated weekly price (maximum pump price).')
    print('NOTE: premium (Super 98) estimated as regular + DOP 5 throughout.')
    print('NOTE: Jun 1 2026 is ALL-TIME HIGH for both gas (88.52) and diesel (68.63).')
    print('NOTE: Gas & diesel were FLAT from Jun 2025 (76.64/58.54) to Mar 2026, then Hormuz spike.')
    print('Sources: GlobalPetrolPrices.com/Dominican-Republic (weekly) | MICM Dominican Republic')

if __name__ == '__main__':
    main()
