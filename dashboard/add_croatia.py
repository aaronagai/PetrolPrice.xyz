"""
add_croatia.py
Creates/overwrites the Croatia sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Croatia, in EUR per litre.

Croatia fuel pricing structure:
  Croatia joined the EU in July 2013 and the Eurozone on 1 January 2023
  (replacing the Croatian Kuna, HRK, at 7.53450 HRK/EUR). It is covered
  by the EC Weekly Oil Bulletin. Fuel prices in Croatia are market-driven
  with no government price cap.

  EC Oil Bulletin has tracked Croatia since 2013; historical data in EUR
  uses the ECB conversion rate for the pre-Eurozone HRK period.

  Grades tracked:
    Euro 95 (E10, Eurosuper 95) — standard petrol → 'regular'
    Eurosuper 98 (E5)           — premium; est. regular + EUR 0.10 → 'premium'
    Auto Diesel (EN 590)        → 'diesel'

  Croatia has a tourism-dependent economy; fuel taxes are moderate
  by EU standards. Croatia joined Eurozone in 2023 which ended
  HRK/EUR conversion uncertainty for fuel pricing.

Key price events:
  2022: Ukraine war drove Croatia petrol to ~€1.75+/L (all-time highs to date)
  2026-04-13: Diesel reached €1.990/L (near all-time high, Hormuz crisis)
  2026-05-25: Euro 95 at €1.700/L; diesel €1.785/L

Currency: EUR per litre (EC Oil Bulletin — Croatia national average).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Croatia (CC BY 4.0) — 52-week history confirmed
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
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 1.700, 1.800, 1.785),
    ('2026-05-18', 1.696, 1.796, 1.816),
    ('2026-05-11', 1.700, 1.800, 1.848),
    ('2026-05-04', 1.700, 1.800, 1.879),
    ('2026-04-27', 1.692, 1.792, 1.886),
    ('2026-04-20', 1.712, 1.812, 1.964),
    ('2026-04-13', 1.720, 1.820, 1.990),
    ('2026-04-06', 1.677, 1.777, 1.868),
    ('2026-03-30', 1.680, 1.780, 1.881),
    ('2026-03-23', 1.565, 1.665, 1.693),
    ('2026-03-16', 1.550, 1.650, 1.672),
    ('2026-03-09', 1.499, 1.599, 1.544),
    ('2026-03-02', 1.479, 1.579, 1.514),
    ('2026-02-23', 1.471, 1.571, 1.494),
    ('2026-02-16', 1.459, 1.559, 1.495),
    ('2026-02-09', 1.459, 1.559, 1.494),
    ('2026-02-02', 1.457, 1.557, 1.473),
    ('2026-01-26', 1.447, 1.547, 1.457),
    ('2026-01-19', 1.419, 1.519, 1.427),
    ('2026-01-12', 1.410, 1.510, 1.428),
    ('2026-01-05', 1.415, 1.515, 1.423),
    ('2025-12-29', 1.376, 1.476, 1.370),
    ('2025-12-22', 1.430, 1.530, 1.400),
    ('2025-12-15', 1.463, 1.563, 1.433),
    ('2025-12-08', 1.471, 1.571, 1.450),
    ('2025-12-01', 1.473, 1.573, 1.509),
    ('2025-11-24', 1.478, 1.578, 1.498),
    ('2025-11-17', 1.461, 1.561, 1.493),
    ('2025-11-10', 1.451, 1.551, 1.463),
    ('2025-11-03', 1.441, 1.541, 1.423),
    ('2025-10-27', 1.431, 1.531, 1.392),
    ('2025-10-20', 1.431, 1.531, 1.412),
    ('2025-10-13', 1.449, 1.549, 1.419),
    ('2025-10-06', 1.479, 1.579, 1.442),
    ('2025-09-29', 1.479, 1.579, 1.439),
    ('2025-09-22', 1.489, 1.589, 1.429),
    ('2025-09-15', 1.489, 1.589, 1.434),
    ('2025-09-08', 1.476, 1.576, 1.420),
    ('2025-09-01', 1.476, 1.576, 1.412),
    ('2025-08-25', 1.466, 1.566, 1.402),
    ('2025-08-18', 1.476, 1.576, 1.420),
    ('2025-08-11', 1.482, 1.582, 1.455),
    ('2025-08-04', 1.468, 1.568, 1.493),
    ('2025-07-28', 1.487, 1.587, 1.513),
    ('2025-07-21', 1.502, 1.602, 1.521),
    ('2025-07-14', 1.505, 1.605, 1.511),
    ('2025-07-07', 1.508, 1.608, 1.511),
    ('2025-06-30', 1.487, 1.587, 1.471),
    ('2025-06-23', 1.483, 1.583, 1.443),
    ('2025-06-16', 1.472, 1.572, 1.420),
    ('2025-06-09', 1.470, 1.570, 1.418),
    ('2025-06-02', 1.472, 1.572, 1.421),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.500, 1.600, 1.490),  # est — Q1 2025
    ('2024-07-01', 1.520, 1.620, 1.510),  # est — mid-2024
    ('2024-01-08', 1.540, 1.640, 1.560),  # est — Jan 2024 (post-Eurozone year 2)
    ('2023-07-03', 1.560, 1.660, 1.570),  # est — mid-2023
    ('2023-01-02', 1.620, 1.720, 1.680),  # est — Jan 2023 (Eurozone start)
    ('2022-07-04', 1.740, 1.840, 1.800),  # est — Ukraine war peak (near all-time high)
    ('2022-01-03', 1.360, 1.460, 1.440),  # est — pre-Ukraine; HRK era
    ('2021-01-04', 1.050, 1.150, 1.030),  # est — COVID recovery; HRK era
    ('2020-05-04', 0.870, 0.970, 0.820),  # est — COVID low
    ('2019-01-07', 1.140, 1.240, 1.130),  # est
    ('2018-10-01', 1.280, 1.380, 1.280),  # est — oil spike
    ('2018-01-08', 1.080, 1.180, 1.060),  # est
    ('2017-01-09', 1.020, 1.120, 0.990),  # est
    ('2016-01-04', 0.940, 1.040, 0.910),  # est — post-oil-crash low
]

YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('croatia')
        print("Found existing Croatia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Croatia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='croatia', rows=120, cols=6)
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

    confirmed = 52
    print(f'\n✅ Croatia sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(ROWS) - confirmed} rows estimated.')
    print('Prices: EUR/litre (EC Oil Bulletin — Croatia national average).')
    print('NOTE: Croatia joined Eurozone Jan 1, 2023 (HRK → EUR at 7.53450 HRK/EUR).')
    print('NOTE: premium (Eurosuper 98) estimated as regular + EUR 0.10 throughout.')
    print('NOTE: Diesel Hormuz peak €1.990 (Apr 13, 2026); gas peak near 2022 highs.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Croatia')

if __name__ == '__main__':
    main()
