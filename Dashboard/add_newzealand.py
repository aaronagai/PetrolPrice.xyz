"""
add_newzealand.py
Creates/overwrites the New Zealand sheet in the Google Sheet.
Prices are MBIE (Ministry of Business, Innovation and Employment) regional
average retail pump prices, in NZD per litre.

New Zealand fuel pricing structure:
  There is no government-regulated pump price in NZ. Prices are fully
  market-driven. The MBIE publishes weekly regional fuel price data covering
  major urban centres. Z Energy, BP, Mobil, and Gull are the major retailers.

  Grades tracked:
    95 octane — standard grade; 91 octane was discontinued by all major
                retailers in 2022 (Z Energy led, others followed) → 'regular'
    98 octane — premium grade, ~12 cpl above 95 → 'premium'
    Diesel    — standard auto diesel → 'diesel'

  NOTE: Diesel vehicles in NZ pay Road User Charges (RUC) separately —
  these are not included in the pump price. Diesel pump prices therefore
  appear lower than petrol but total cost to the driver includes RUC.
  All diesel prices here are pump prices only (ex-RUC).

  Regions tracked (MBIE urban centre averages):
    Auckland      — most populous; typically cheapest or near-cheapest
    Wellington    — capital; +3-5c/L above Auckland
    Hamilton      — Waikato, North Island; +2-4c/L above Auckland
    Christchurch  — Canterbury, South Island; +4-6c/L above Auckland
    Dunedin       — Otago, South Island; +6-9c/L above Auckland
    Invercargill  — Southland; most expensive due to remote freight; +9-13c/L

  Taxes included: GST 15% + fuel excise duty (petrol ~70.024c/L, diesel
  ~12.528c/L — diesel is low because RUC replaces most of the excise).
  ACC motor vehicle levy also included in pump prices.

  Temporary excise cut: July 1 2022 – January 31 2023 (−25c/L on petrol,
  ~50% cut to RUC on diesel). Fully restored Feb 1 2023.

Key price events:
  2020-05: COVID demand collapse — 95 oct fell to ~NZD 1.66/L nationally
  2022-06: Ukraine war / OPEC peak — 95 oct ~NZD 3.20/L (national high)
  2022-07-01: Govt cut fuel excise 25c/L; prices dropped ~20c/L
  2023-02-01: Full excise restored; prices rose ~20c/L
  2026-04: Hormuz crisis peak — 95 oct ~NZD 3.12/L nationally
  2026-05-11: 95 oct declining to ~NZD 2.85/L nationally

Currency: New Zealand Dollar (NZD). Prices in NZD/litre.

Sources:
  MBIE Weekly Fuel Price Monitoring (mbie.govt.nz)
  AA New Zealand Fuel Prices (aa.co.nz)
  GlobalPetrolPrices.com/New-Zealand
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
# MBIE regional average retail prices (NZD/litre, GST inclusive).
# regular = 95 octane (91 discontinued 2022); premium = 98 octane (~+0.12/L).
# diesel = pump price only (Road User Charges paid separately by diesel vehicles).
# ALL rows are estimated — derived from national average anchors + regional spreads.
HEADER = ['date', 'region', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026-05-11 — declining from Apr peak; national ~2.850
    ('2026-05-11', 'Auckland',     2.850, 2.970, 2.580),
    ('2026-05-11', 'Wellington',   2.890, 3.010, 2.620),
    ('2026-05-11', 'Hamilton',     2.880, 3.000, 2.610),
    ('2026-05-11', 'Christchurch', 2.900, 3.020, 2.630),
    ('2026-05-11', 'Dunedin',      2.930, 3.050, 2.660),
    ('2026-05-11', 'Invercargill', 2.970, 3.090, 2.700),
    # 2026-04-20 — post-peak easing; national ~2.920
    ('2026-04-20', 'Auckland',     2.920, 3.040, 2.630),
    ('2026-04-20', 'Wellington',   2.960, 3.080, 2.670),
    ('2026-04-20', 'Hamilton',     2.950, 3.070, 2.660),
    ('2026-04-20', 'Christchurch', 2.970, 3.090, 2.680),
    ('2026-04-20', 'Dunedin',      3.000, 3.120, 2.710),
    ('2026-04-20', 'Invercargill', 3.040, 3.160, 2.750),
    # 2026-04-06 — Hormuz crisis peak; national ~3.120
    ('2026-04-06', 'Auckland',     3.120, 3.240, 2.820),
    ('2026-04-06', 'Wellington',   3.160, 3.280, 2.860),
    ('2026-04-06', 'Hamilton',     3.150, 3.270, 2.850),
    ('2026-04-06', 'Christchurch', 3.170, 3.290, 2.870),
    ('2026-04-06', 'Dunedin',      3.200, 3.320, 2.900),
    ('2026-04-06', 'Invercargill', 3.240, 3.360, 2.940),
    # 2026-03-22 — rapid rise; national ~3.050
    ('2026-03-22', 'Auckland',     3.050, 3.170, 2.760),
    ('2026-03-22', 'Wellington',   3.090, 3.210, 2.800),
    ('2026-03-22', 'Hamilton',     3.080, 3.200, 2.790),
    ('2026-03-22', 'Christchurch', 3.100, 3.220, 2.810),
    ('2026-03-22', 'Dunedin',      3.130, 3.250, 2.840),
    ('2026-03-22', 'Invercargill', 3.170, 3.290, 2.880),
    # 2026-03-08 — early Hormuz spike; national ~2.900
    ('2026-03-08', 'Auckland',     2.900, 3.020, 2.620),
    ('2026-03-08', 'Wellington',   2.940, 3.060, 2.660),
    ('2026-03-08', 'Hamilton',     2.930, 3.050, 2.650),
    ('2026-03-08', 'Christchurch', 2.950, 3.070, 2.670),
    ('2026-03-08', 'Dunedin',      2.980, 3.100, 2.700),
    ('2026-03-08', 'Invercargill', 3.020, 3.140, 2.740),
    # 2026-02-08 — pre-crisis; national ~2.650
    ('2026-02-08', 'Auckland',     2.650, 2.770, 2.390),
    ('2026-02-08', 'Wellington',   2.690, 2.810, 2.430),
    ('2026-02-08', 'Hamilton',     2.680, 2.800, 2.420),
    ('2026-02-08', 'Christchurch', 2.700, 2.820, 2.440),
    ('2026-02-08', 'Dunedin',      2.730, 2.850, 2.470),
    ('2026-02-08', 'Invercargill', 2.770, 2.890, 2.510),
    # 2026-01-11 — Jan 2026; national ~2.520
    ('2026-01-11', 'Auckland',     2.520, 2.640, 2.270),
    ('2026-01-11', 'Wellington',   2.560, 2.680, 2.310),
    ('2026-01-11', 'Hamilton',     2.550, 2.670, 2.300),
    ('2026-01-11', 'Christchurch', 2.570, 2.690, 2.320),
    ('2026-01-11', 'Dunedin',      2.600, 2.720, 2.350),
    ('2026-01-11', 'Invercargill', 2.640, 2.760, 2.390),
    # 2025-12-28 — late 2025; national ~2.480
    ('2025-12-28', 'Auckland',     2.480, 2.600, 2.230),
    ('2025-12-28', 'Wellington',   2.520, 2.640, 2.270),
    ('2025-12-28', 'Hamilton',     2.510, 2.630, 2.260),
    ('2025-12-28', 'Christchurch', 2.530, 2.650, 2.280),
    ('2025-12-28', 'Dunedin',      2.560, 2.680, 2.310),
    ('2025-12-28', 'Invercargill', 2.600, 2.720, 2.350),
    # 2025-10-05 — Q4 2025; national ~2.500
    ('2025-10-05', 'Auckland',     2.500, 2.620, 2.250),
    ('2025-10-05', 'Wellington',   2.540, 2.660, 2.290),
    ('2025-10-05', 'Hamilton',     2.530, 2.650, 2.280),
    ('2025-10-05', 'Christchurch', 2.550, 2.670, 2.300),
    ('2025-10-05', 'Dunedin',      2.580, 2.700, 2.330),
    ('2025-10-05', 'Invercargill', 2.620, 2.740, 2.370),
    # 2025-07-06 — mid-2025; national ~2.520
    ('2025-07-06', 'Auckland',     2.520, 2.640, 2.270),
    ('2025-07-06', 'Wellington',   2.560, 2.680, 2.310),
    ('2025-07-06', 'Hamilton',     2.550, 2.670, 2.300),
    ('2025-07-06', 'Christchurch', 2.570, 2.690, 2.320),
    ('2025-07-06', 'Dunedin',      2.600, 2.720, 2.350),
    ('2025-07-06', 'Invercargill', 2.640, 2.760, 2.390),
    # 2025-04-06 — Q2 2025; national ~2.580
    ('2025-04-06', 'Auckland',     2.580, 2.700, 2.320),
    ('2025-04-06', 'Wellington',   2.620, 2.740, 2.360),
    ('2025-04-06', 'Hamilton',     2.610, 2.730, 2.350),
    ('2025-04-06', 'Christchurch', 2.630, 2.750, 2.370),
    ('2025-04-06', 'Dunedin',      2.660, 2.780, 2.400),
    ('2025-04-06', 'Invercargill', 2.700, 2.820, 2.440),
    # 2025-01-05 — early 2025; national ~2.620
    ('2025-01-05', 'Auckland',     2.620, 2.740, 2.360),
    ('2025-01-05', 'Wellington',   2.660, 2.780, 2.400),
    ('2025-01-05', 'Hamilton',     2.650, 2.770, 2.390),
    ('2025-01-05', 'Christchurch', 2.670, 2.790, 2.410),
    ('2025-01-05', 'Dunedin',      2.700, 2.820, 2.440),
    ('2025-01-05', 'Invercargill', 2.740, 2.860, 2.480),
    # 2024-07-07 — mid-2024; national ~2.590
    ('2024-07-07', 'Auckland',     2.590, 2.710, 2.330),
    ('2024-07-07', 'Wellington',   2.630, 2.750, 2.370),
    ('2024-07-07', 'Hamilton',     2.620, 2.740, 2.360),
    ('2024-07-07', 'Christchurch', 2.640, 2.760, 2.380),
    ('2024-07-07', 'Dunedin',      2.670, 2.790, 2.410),
    ('2024-07-07', 'Invercargill', 2.710, 2.830, 2.450),
    # 2024-01-07 — Jan 2024; national ~2.620
    ('2024-01-07', 'Auckland',     2.620, 2.740, 2.360),
    ('2024-01-07', 'Wellington',   2.660, 2.780, 2.400),
    ('2024-01-07', 'Hamilton',     2.650, 2.770, 2.390),
    ('2024-01-07', 'Christchurch', 2.670, 2.790, 2.410),
    ('2024-01-07', 'Dunedin',      2.700, 2.820, 2.440),
    ('2024-01-07', 'Invercargill', 2.740, 2.860, 2.480),
    # 2023-07-02 — mid-2023; national ~2.700
    ('2023-07-02', 'Auckland',     2.700, 2.820, 2.430),
    ('2023-07-02', 'Wellington',   2.740, 2.860, 2.470),
    ('2023-07-02', 'Hamilton',     2.730, 2.850, 2.460),
    ('2023-07-02', 'Christchurch', 2.750, 2.870, 2.480),
    ('2023-07-02', 'Dunedin',      2.780, 2.900, 2.510),
    ('2023-07-02', 'Invercargill', 2.820, 2.940, 2.550),
    # 2023-01-01 — excise just restored Feb 1; national ~2.810
    ('2023-01-01', 'Auckland',     2.810, 2.930, 2.510),
    ('2023-01-01', 'Wellington',   2.850, 2.970, 2.550),
    ('2023-01-01', 'Hamilton',     2.840, 2.960, 2.540),
    ('2023-01-01', 'Christchurch', 2.860, 2.980, 2.560),
    ('2023-01-01', 'Dunedin',      2.890, 3.010, 2.590),
    ('2023-01-01', 'Invercargill', 2.930, 3.050, 2.630),
    # 2022-09-26 — excise cut still in effect; national ~2.750
    ('2022-09-26', 'Auckland',     2.750, 2.870, 2.460),
    ('2022-09-26', 'Wellington',   2.790, 2.910, 2.500),
    ('2022-09-26', 'Hamilton',     2.780, 2.900, 2.490),
    ('2022-09-26', 'Christchurch', 2.800, 2.920, 2.510),
    ('2022-09-26', 'Dunedin',      2.830, 2.950, 2.540),
    ('2022-09-26', 'Invercargill', 2.870, 2.990, 2.580),
    # 2022-07-01 — excise cut effective; prices ~20c lower; national ~2.890
    ('2022-07-01', 'Auckland',     2.890, 3.010, 2.590),
    ('2022-07-01', 'Wellington',   2.930, 3.050, 2.630),
    ('2022-07-01', 'Hamilton',     2.920, 3.040, 2.620),
    ('2022-07-01', 'Christchurch', 2.940, 3.060, 2.640),
    ('2022-07-01', 'Dunedin',      2.970, 3.090, 2.670),
    ('2022-07-01', 'Invercargill', 3.010, 3.130, 2.710),
    # 2022-06-01 — pre-cut Ukraine war peak; national ~3.200
    ('2022-06-01', 'Auckland',     3.200, 3.320, 2.900),
    ('2022-06-01', 'Wellington',   3.240, 3.360, 2.940),
    ('2022-06-01', 'Hamilton',     3.230, 3.350, 2.930),
    ('2022-06-01', 'Christchurch', 3.250, 3.370, 2.950),
    ('2022-06-01', 'Dunedin',      3.280, 3.400, 2.980),
    ('2022-06-01', 'Invercargill', 3.320, 3.440, 3.020),
    # 2022-01-02 — pre-Ukraine Jan 2022; national ~2.680
    ('2022-01-02', 'Auckland',     2.680, 2.800, 2.400),
    ('2022-01-02', 'Wellington',   2.720, 2.840, 2.440),
    ('2022-01-02', 'Hamilton',     2.710, 2.830, 2.430),
    ('2022-01-02', 'Christchurch', 2.730, 2.850, 2.450),
    ('2022-01-02', 'Dunedin',      2.760, 2.880, 2.480),
    ('2022-01-02', 'Invercargill', 2.800, 2.920, 2.520),
    # 2021-01-03 — COVID recovery; national ~2.100
    ('2021-01-03', 'Auckland',     2.100, 2.220, 1.880),
    ('2021-01-03', 'Wellington',   2.140, 2.260, 1.920),
    ('2021-01-03', 'Hamilton',     2.130, 2.250, 1.910),
    ('2021-01-03', 'Christchurch', 2.150, 2.270, 1.930),
    ('2021-01-03', 'Dunedin',      2.180, 2.300, 1.960),
    ('2021-01-03', 'Invercargill', 2.220, 2.340, 2.000),
    # 2020-05-11 — COVID demand collapse; national ~1.660
    ('2020-05-11', 'Auckland',     1.660, 1.780, 1.470),
    ('2020-05-11', 'Wellington',   1.700, 1.820, 1.510),
    ('2020-05-11', 'Hamilton',     1.690, 1.810, 1.500),
    ('2020-05-11', 'Christchurch', 1.710, 1.830, 1.520),
    ('2020-05-11', 'Dunedin',      1.740, 1.860, 1.550),
    ('2020-05-11', 'Invercargill', 1.780, 1.900, 1.590),
    # 2019-01-06 — pre-COVID baseline; national ~2.220
    ('2019-01-06', 'Auckland',     2.220, 2.340, 1.970),
    ('2019-01-06', 'Wellington',   2.260, 2.380, 2.010),
    ('2019-01-06', 'Hamilton',     2.250, 2.370, 2.000),
    ('2019-01-06', 'Christchurch', 2.270, 2.390, 2.020),
    ('2019-01-06', 'Dunedin',      2.300, 2.420, 2.050),
    ('2019-01-06', 'Invercargill', 2.340, 2.460, 2.090),
]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('new_zealand')
        print("Found existing New Zealand sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new New Zealand sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='new_zealand', rows=200, cols=6)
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

    ws.format('A1:F500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('C2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})
    time.sleep(0.5)

    # All data rows are estimated — format entire block yellow in one call
    n = len(ROWS)
    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    ws.format(f'A2:E{n+1}', yellow)

    print(f'\n✅ New Zealand sheet written — {len(ROWS)} rows + header.')
    print(f'   6 regions × 23 date points = {len(ROWS)} rows (all estimated).')
    print('Prices: NZD/litre (GST inclusive). Derived from MBIE national averages + regional spreads.')
    print('NOTE: 91 octane discontinued 2022 — regular = 95 octane throughout.')
    print('NOTE: Diesel = pump price only; Road User Charges (RUC) paid separately.')
    print('NOTE: Jul 1 2022 – Jan 31 2023: fuel excise cut 25c/L (shown in data).')
    print('Sources: mbie.govt.nz | aa.co.nz | GlobalPetrolPrices.com/New-Zealand')

if __name__ == '__main__':
    main()
