"""
add_switzerland.py
Creates/overwrites the Switzerland sheet in the Google Sheet.
Prices are national average retail pump prices in Swiss Franc (CHF) per litre.

Switzerland fuel pricing structure:
  There is no government-set maximum pump price in Switzerland. Prices are
  fully market-driven. Switzerland is not an EU member and is not covered
  by the EC Weekly Oil Bulletin. Prices are monitored by the Swiss Federal
  Office of Energy (SFOE/BFE) and tracked by Comparis.ch and TCS.

  Grades tracked:
    Super 95     — standard petrol (RON 95); dominant grade → 'regular'
    Super Plus 98 — premium grade (RON 98); ~10 Rp/L above Super 95 → 'premium'
    Diesel        — standard auto diesel → 'diesel'

  NOTE: premium values are estimated as regular + CHF 0.10 throughout.

  Switzerland's mineral oil tax is relatively high (~73 Rp/L petrol,
  ~76 Rp/L diesel — diesel taxed slightly higher than petrol, unlike most
  countries). VAT is 8.1%. Despite high taxes, pump prices are often
  cheaper than neighbouring France/Germany/Italy because:
    1. CHF is strong vs USD (crude is priced in USD); when USD weakens,
       Swiss importers pay less in CHF terms.
    2. Efficient, competitive retail market with thin margins.

  Swiss prices are notably less volatile than EU peers — the strong CHF
  acts as a natural buffer against crude price swings.

  Switzerland has no autobahn vignette fuel surcharge; fuel and vignette
  (CHF 40/year for highways) are separate costs.

Key price events:
  2020-09-07: COVID demand collapse — diesel all-time low CHF 1.36/L
  2022-08-01: Ukraine war peak — diesel all-time high CHF 2.36/L
  2022-06: Super 95 reached ~CHF 2.10/L (peak)
  2025: Stable, declining year — Super 95 ~CHF 1.65–1.70/L
  2026-04: Hormuz crisis — diesel CHF 2.170/L; Super 95 ~CHF 2.05/L
  2026-05-25: Super 95 CHF 1.92/L; diesel CHF 2.13/L (confirmed)

Currency: Swiss Franc (CHF). Prices in CHF/litre.

Sources:
  GlobalPetrolPrices.com/Switzerland — weekly national average
  CEIC — Switzerland gasoline/diesel retail prices
  Comparis.ch — Swiss fuel price trend monitoring
  SWI swissinfo.ch — price reporting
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
# Swiss national average retail price (CHF/litre, all taxes inclusive).
# regular = Super 95; premium = Super Plus 98 estimated as regular + CHF 0.10;
# diesel = standard auto diesel.
# Confirmed rows = white; estimated rows = yellow (YELLOW_ROWS below).
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026 — Hormuz crisis spike then partial easing
    ('2026-05-25', 1.920, 2.020, 2.130),  # confirmed — GlobalPetrolPrices May 25
    ('2026-05-11', 1.940, 2.040, 2.150),  # estimated — declining from Apr peak
    ('2026-04-27', 2.020, 2.120, 2.150),  # estimated — post-peak easing
    ('2026-04-13', 2.050, 2.150, 2.170),  # diesel confirmed — CEIC Apr 2026; regular estimated
    ('2026-03-30', 2.000, 2.100, 2.050),  # estimated — rising sharply
    ('2026-03-16', 1.900, 2.000, 1.940),  # estimated — early Hormuz spike
    ('2026-03-02', 1.830, 1.930, 1.880),  # estimated — pre-crisis
    # 2026 Jan–Feb — stable pre-crisis
    ('2026-02-09', 1.720, 1.820, 1.760),  # estimated
    ('2026-01-12', 1.700, 1.800, 1.740),  # estimated — Jan 2026 baseline
    # 2025 — stable declining year
    ('2025-12-28', 1.680, 1.780, 1.720),  # estimated — year-end 2025
    ('2025-10-06', 1.660, 1.760, 1.700),  # estimated — Q4 2025
    ('2025-07-07', 1.650, 1.750, 1.690),  # estimated — mid-2025
    ('2025-04-07', 1.670, 1.770, 1.710),  # estimated — Q2 2025
    ('2025-01-06', 1.700, 1.800, 1.740),  # estimated — early 2025
    # 2024
    ('2024-07-01', 1.720, 1.820, 1.760),  # estimated — mid-2024
    ('2024-01-08', 1.760, 1.860, 1.800),  # estimated — Jan 2024
    # 2023 — declining from 2022 peaks
    ('2023-07-03', 1.820, 1.920, 1.870),  # estimated — mid-2023
    ('2023-01-02', 1.920, 2.020, 2.000),  # estimated — Jan 2023
    # 2022 — Ukraine war spike
    ('2022-08-01', 2.080, 2.180, 2.360),  # diesel confirmed all-time high CHF 2.36 (GlobalPetrolPrices)
    ('2022-06-06', 2.100, 2.200, 2.280),  # estimated — Super 95 peak period
    ('2022-01-03', 1.720, 1.820, 1.680),  # estimated — pre-Ukraine Jan 2022
    # 2021
    ('2021-01-04', 1.380, 1.480, 1.360),  # estimated — COVID recovery
    # 2020 — COVID demand collapse
    ('2020-09-07', 1.210, 1.310, 1.360),  # diesel confirmed all-time low CHF 1.36 (GlobalPetrolPrices)
    ('2020-05-11', 1.180, 1.280, 1.380),  # estimated — COVID low period
    # 2019 — pre-COVID baseline
    ('2019-01-07', 1.550, 1.650, 1.520),  # estimated — stable pre-COVID year
]

# Confirmed rows (0-based): 0 (May 25 2026), 3 (Apr diesel), 18 (Aug 2022 diesel high), 22 (Sep 2020 diesel low)
YELLOW_ROWS = [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 23, 24]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('switzerland')
        print("Found existing Switzerland sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Switzerland sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='switzerland', rows=60, cols=6)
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

    confirmed = len(ROWS) - len(YELLOW_ROWS)
    print(f'\n✅ Switzerland sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} confirmed rows; {len(YELLOW_ROWS)} estimated rows (yellow).')
    print('Prices: CHF/litre. National average retail price.')
    print('NOTE: Not EU member — no EC Oil Bulletin coverage. Source: GlobalPetrolPrices / CEIC.')
    print('NOTE: premium (Super Plus 98) estimated as regular + CHF 0.10 throughout.')
    print('Sources: globalpetrolprices.com/Switzerland | ceicdata.com | comparis.ch')

if __name__ == '__main__':
    main()
