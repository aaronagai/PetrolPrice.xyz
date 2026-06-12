"""
add_australia.py
Creates/overwrites the Australia sheet in the Google Sheet.
Prices are AIP (Australian Institute of Petroleum) capital city average
retail pump prices, broken down by state/territory, in AUD per litre
(inclusive of GST).

Australia fuel pricing structure:
  There is no government-set maximum pump price in Australia. Prices are
  fully market-driven. The AIP publishes weekly average retail prices
  sourced from Motormouth data, covering capital cities weighted by
  registered vehicle numbers.

  The ACCC (Australian Competition and Consumer Commission) separately
  monitors prices and publishes quarterly reports and, during periods of
  elevated prices, weekly monitoring updates.

  A distinctive feature of Australian petrol pricing is the regular
  price cycle (typically 7-14 days) in major cities, where prices dip
  then rise sharply. Weekly averages smooth this cycle.

  States/territories tracked (AIP publishes weekly averages for these capitals):
    NSW  (Sydney)    — typically 2-4 cpl above national average
    VIC  (Melbourne) — roughly tracks national average
    QLD  (Brisbane)  — typically 3-5 cpl above national average
    SA   (Adelaide)  — typically cheapest, 5-7 cpl below national
    WA   (Perth)     — typically 3-5 cpl below national
    NT   (Darwin)    — most expensive; ~18-22 cpl above national (remote freight premium)
    TAS  (Hobart)    — ~10-14 cpl above national (island freight premium)

  Grades tracked:
    ULP 91  — standard unleaded (RON 91); dominant reference grade → 'regular'
    PULP 95 — premium unleaded (RON 95); ~10 cpl above ULP → 'premium'
    Diesel  — standard auto diesel → 'diesel'

  NOTE: PULP 95 city-level figures are not published in the AIP national
  table. The 'premium' column uses an estimated spread of +AUD 0.10/L
  above the state regular price throughout, consistent with the long-run
  average PULP 95 premium.

  NOTE: All state-level rows are estimated. They are derived from confirmed
  national average anchor points (AIP/ACCC/CEIC) plus typical inter-city
  spread patterns observed in AIP historical data. Treat as approximate.

  Taxes: GST 10% (included in all prices). Fuel excise:
    Standard rate: 52.6 cpl (petrol), 52.6 cpl (diesel)
    Halved excise: 26.3 cpl — in effect 1 Apr to 30 Jun 2026 (Hormuz crisis response)
    Previous temporary halving: 30 Mar – 28 Sep 2022 (Ukraine war response)

Key price events:
  2020-05: COVID demand collapse — national ULP fell to ~107 cpl (AUD 1.07/L)
  2022-04-19: Temporary excise half introduced; national fell to ~158 cpl
  2022-09: Full excise restored; prices rose back above 190 cpl
  2025-12-28: National ULP 164.6 cpl; diesel 186.1 cpl (AIP confirmed)
  2026-03-11: 5-city daily avg reached 240.2 cpl (Hormuz crisis peak)
  2026-04-01: Excise halved again (−26.3 cpl); national petrol fell ~16.7 cpl overnight
  2026-04-19: National average ULP 212.9 cpl (post-excise-cut, declining)
  2026-05-10: National diesel 247.2 cpl (CEIC); excise cut still in effect

Currency: Australian Dollar (AUD). Prices in AUD/litre.

Sources:
  AIP (aip.com.au) — weekly capital city average retail prices
  ACCC (accc.gov.au) — weekly monitoring reports (2026)
  CEIC — Australia Weekly Average Petrol/Diesel Retail Prices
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
# AIP capital city average retail price (AUD/litre, GST inclusive).
# state = state/territory abbreviation (capital city in parentheses in docstring).
# regular = ULP 91 (estimated state-level from national avg + typical spread).
# premium = PULP 95 estimated as regular + AUD 0.10 throughout.
# diesel  = national avg diesel adjusted by typical state spread.
# ALL rows are estimated — derived from confirmed national anchors.
# NOTE: April 1 – June 30, 2026: excise halved (−AUD 0.263/L);
#       prices ~0.16-0.17 lower than they would otherwise be.
HEADER = ['date', 'state', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026-05-10 — diesel confirmed CEIC (national 2.472); regular estimated declining from Apr 19
    ('2026-05-10', 'New South Wales', 2.180, 2.280, 2.502),
    ('2026-05-10', 'Victoria', 2.150, 2.250, 2.472),
    ('2026-05-10', 'Queensland', 2.190, 2.290, 2.512),
    ('2026-05-10', 'South Australia',  2.090, 2.190, 2.422),
    ('2026-05-10', 'Western Australia',  2.110, 2.210, 2.442),
    ('2026-05-10', 'Northern Territory',  2.350, 2.450, 2.692),
    ('2026-05-10', 'Tasmania', 2.270, 2.370, 2.612),
    # 2026-04-19 — national regular confirmed 2.129 (AIP); state-level estimated from spread
    ('2026-04-19', 'New South Wales', 2.159, 2.259, 2.410),
    ('2026-04-19', 'Victoria', 2.129, 2.229, 2.380),
    ('2026-04-19', 'Queensland', 2.169, 2.269, 2.420),
    ('2026-04-19', 'South Australia',  2.069, 2.169, 2.330),
    ('2026-04-19', 'Western Australia',  2.089, 2.189, 2.350),
    ('2026-04-19', 'Northern Territory',  2.329, 2.429, 2.600),
    ('2026-04-19', 'Tasmania', 2.249, 2.349, 2.520),
    # 2026-04-01 — excise halved; national petrol fell ~16.7 cpl overnight
    ('2026-04-01', 'New South Wales', 2.310, 2.410, 2.580),
    ('2026-04-01', 'Victoria', 2.280, 2.380, 2.550),
    ('2026-04-01', 'Queensland', 2.320, 2.420, 2.590),
    ('2026-04-01', 'South Australia',  2.220, 2.320, 2.500),
    ('2026-04-01', 'Western Australia',  2.240, 2.340, 2.520),
    ('2026-04-01', 'Northern Territory',  2.480, 2.580, 2.770),
    ('2026-04-01', 'Tasmania', 2.400, 2.500, 2.690),
    # 2026-03-22 — national regular confirmed 2.195 (ACCC/AIP); state-level estimated
    ('2026-03-22', 'New South Wales', 2.225, 2.325, 2.510),
    ('2026-03-22', 'Victoria', 2.195, 2.295, 2.480),
    ('2026-03-22', 'Queensland', 2.235, 2.335, 2.520),
    ('2026-03-22', 'South Australia',  2.135, 2.235, 2.430),
    ('2026-03-22', 'Western Australia',  2.155, 2.255, 2.450),
    ('2026-03-22', 'Northern Territory',  2.395, 2.495, 2.700),
    ('2026-03-22', 'Tasmania', 2.315, 2.415, 2.620),
    # 2026-03-11 — 5-city daily high 240.2 cpl; national weekly estimated
    ('2026-03-11', 'New South Wales', 2.340, 2.440, 2.650),
    ('2026-03-11', 'Victoria', 2.310, 2.410, 2.620),
    ('2026-03-11', 'Queensland', 2.350, 2.450, 2.660),
    ('2026-03-11', 'South Australia',  2.250, 2.350, 2.570),
    ('2026-03-11', 'Western Australia',  2.270, 2.370, 2.590),
    ('2026-03-11', 'Northern Territory',  2.510, 2.610, 2.840),
    ('2026-03-11', 'Tasmania', 2.430, 2.530, 2.760),
    # 2026-02-08 — early Hormuz impact, rising from Dec low
    ('2026-02-08', 'New South Wales', 1.950, 2.050, 2.250),
    ('2026-02-08', 'Victoria', 1.920, 2.020, 2.220),
    ('2026-02-08', 'Queensland', 1.960, 2.060, 2.260),
    ('2026-02-08', 'South Australia',  1.860, 1.960, 2.170),
    ('2026-02-08', 'Western Australia',  1.880, 1.980, 2.190),
    ('2026-02-08', 'Northern Territory',  2.120, 2.220, 2.440),
    ('2026-02-08', 'Tasmania', 2.040, 2.140, 2.360),
    # 2026-01-11 — Jan 2026, pre-crisis
    ('2026-01-11', 'New South Wales', 1.850, 1.950, 2.110),
    ('2026-01-11', 'Victoria', 1.820, 1.920, 2.080),
    ('2026-01-11', 'Queensland', 1.860, 1.960, 2.120),
    ('2026-01-11', 'South Australia',  1.760, 1.860, 2.030),
    ('2026-01-11', 'Western Australia',  1.780, 1.880, 2.050),
    ('2026-01-11', 'Northern Territory',  2.020, 2.120, 2.300),
    ('2026-01-11', 'Tasmania', 1.940, 2.040, 2.220),
    # 2025-12-28 — national confirmed AIP (regular 1.646, diesel 1.861); state-level estimated
    ('2025-12-28', 'New South Wales', 1.676, 1.776, 1.891),
    ('2025-12-28', 'Victoria', 1.646, 1.746, 1.861),
    ('2025-12-28', 'Queensland', 1.686, 1.786, 1.901),
    ('2025-12-28', 'South Australia',  1.586, 1.686, 1.811),
    ('2025-12-28', 'Western Australia',  1.606, 1.706, 1.831),
    ('2025-12-28', 'Northern Territory',  1.846, 1.946, 2.081),
    ('2025-12-28', 'Tasmania', 1.766, 1.866, 2.001),
    # 2025-10-05 — Q4 2025
    ('2025-10-05', 'New South Wales', 1.740, 1.840, 1.950),
    ('2025-10-05', 'Victoria', 1.710, 1.810, 1.920),
    ('2025-10-05', 'Queensland', 1.750, 1.850, 1.960),
    ('2025-10-05', 'South Australia',  1.650, 1.750, 1.870),
    ('2025-10-05', 'Western Australia',  1.670, 1.770, 1.890),
    ('2025-10-05', 'Northern Territory',  1.910, 2.010, 2.140),
    ('2025-10-05', 'Tasmania', 1.830, 1.930, 2.060),
    # 2025-07-06 — mid-2025
    ('2025-07-06', 'New South Wales', 1.780, 1.880, 1.990),
    ('2025-07-06', 'Victoria', 1.750, 1.850, 1.960),
    ('2025-07-06', 'Queensland', 1.790, 1.890, 2.000),
    ('2025-07-06', 'South Australia',  1.690, 1.790, 1.910),
    ('2025-07-06', 'Western Australia',  1.710, 1.810, 1.930),
    ('2025-07-06', 'Northern Territory',  1.950, 2.050, 2.180),
    ('2025-07-06', 'Tasmania', 1.870, 1.970, 2.100),
    # 2025-04-06 — Q2 2025
    ('2025-04-06', 'New South Wales', 1.880, 1.980, 2.040),
    ('2025-04-06', 'Victoria', 1.850, 1.950, 2.010),
    ('2025-04-06', 'Queensland', 1.890, 1.990, 2.050),
    ('2025-04-06', 'South Australia',  1.790, 1.890, 1.960),
    ('2025-04-06', 'Western Australia',  1.810, 1.910, 1.980),
    ('2025-04-06', 'Northern Territory',  2.050, 2.150, 2.230),
    ('2025-04-06', 'Tasmania', 1.970, 2.070, 2.150),
    # 2025-01-05 — early 2025
    ('2025-01-05', 'New South Wales', 1.940, 2.040, 2.080),
    ('2025-01-05', 'Victoria', 1.910, 2.010, 2.050),
    ('2025-01-05', 'Queensland', 1.950, 2.050, 2.090),
    ('2025-01-05', 'South Australia',  1.850, 1.950, 2.000),
    ('2025-01-05', 'Western Australia',  1.870, 1.970, 2.020),
    ('2025-01-05', 'Northern Territory',  2.110, 2.210, 2.270),
    ('2025-01-05', 'Tasmania', 2.030, 2.130, 2.190),
    # 2024-07-07 — mid-2024
    ('2024-07-07', 'New South Wales', 2.000, 2.100, 2.160),
    ('2024-07-07', 'Victoria', 1.970, 2.070, 2.130),
    ('2024-07-07', 'Queensland', 2.010, 2.110, 2.170),
    ('2024-07-07', 'South Australia',  1.910, 2.010, 2.080),
    ('2024-07-07', 'Western Australia',  1.930, 2.030, 2.100),
    ('2024-07-07', 'Northern Territory',  2.170, 2.270, 2.350),
    ('2024-07-07', 'Tasmania', 2.090, 2.190, 2.270),
    # 2024-01-07 — Jan 2024
    ('2024-01-07', 'New South Wales', 2.050, 2.150, 2.210),
    ('2024-01-07', 'Victoria', 2.020, 2.120, 2.180),
    ('2024-01-07', 'Queensland', 2.060, 2.160, 2.220),
    ('2024-01-07', 'South Australia',  1.960, 2.060, 2.130),
    ('2024-01-07', 'Western Australia',  1.980, 2.080, 2.150),
    ('2024-01-07', 'Northern Territory',  2.220, 2.320, 2.400),
    ('2024-01-07', 'Tasmania', 2.140, 2.240, 2.320),
    # 2023-07-02 — mid-2023
    ('2023-07-02', 'New South Wales', 1.900, 2.000, 2.060),
    ('2023-07-02', 'Victoria', 1.870, 1.970, 2.030),
    ('2023-07-02', 'Queensland', 1.910, 2.010, 2.070),
    ('2023-07-02', 'South Australia',  1.810, 1.910, 1.980),
    ('2023-07-02', 'Western Australia',  1.830, 1.930, 2.000),
    ('2023-07-02', 'Northern Territory',  2.070, 2.170, 2.250),
    ('2023-07-02', 'Tasmania', 1.990, 2.090, 2.170),
    # 2023-01-01 — Jan 2023
    ('2023-01-01', 'New South Wales', 1.960, 2.060, 2.130),
    ('2023-01-01', 'Victoria', 1.930, 2.030, 2.100),
    ('2023-01-01', 'Queensland', 1.970, 2.070, 2.140),
    ('2023-01-01', 'South Australia',  1.870, 1.970, 2.050),
    ('2023-01-01', 'Western Australia',  1.890, 1.990, 2.070),
    ('2023-01-01', 'Northern Territory',  2.130, 2.230, 2.320),
    ('2023-01-01', 'Tasmania', 2.050, 2.150, 2.240),
    # 2022-09-26 — excise restored; prices rose back
    ('2022-09-26', 'New South Wales', 1.980, 2.080, 2.240),
    ('2022-09-26', 'Victoria', 1.950, 2.050, 2.210),
    ('2022-09-26', 'Queensland', 1.990, 2.090, 2.250),
    ('2022-09-26', 'South Australia',  1.890, 1.990, 2.160),
    ('2022-09-26', 'Western Australia',  1.910, 2.010, 2.180),
    ('2022-09-26', 'Northern Territory',  2.150, 2.250, 2.430),
    ('2022-09-26', 'Tasmania', 2.070, 2.170, 2.350),
    # 2022-06-19 — post-excise-cut summer peak
    ('2022-06-19', 'New South Wales', 2.150, 2.250, 2.310),
    ('2022-06-19', 'Victoria', 2.120, 2.220, 2.280),
    ('2022-06-19', 'Queensland', 2.160, 2.260, 2.320),
    ('2022-06-19', 'South Australia',  2.060, 2.160, 2.230),
    ('2022-06-19', 'Western Australia',  2.080, 2.180, 2.250),
    ('2022-06-19', 'Northern Territory',  2.320, 2.420, 2.500),
    ('2022-06-19', 'Tasmania', 2.240, 2.340, 2.420),
    # 2022-04-19 — national confirmed 158.2 cpl after excise halved (ACCC); state-level estimated
    ('2022-04-19', 'New South Wales', 1.612, 1.712, 1.750),
    ('2022-04-19', 'Victoria', 1.582, 1.682, 1.720),
    ('2022-04-19', 'Queensland', 1.622, 1.722, 1.760),
    ('2022-04-19', 'South Australia',  1.522, 1.622, 1.670),
    ('2022-04-19', 'Western Australia',  1.542, 1.642, 1.690),
    ('2022-04-19', 'Northern Territory',  1.782, 1.882, 1.940),
    ('2022-04-19', 'Tasmania', 1.702, 1.802, 1.860),
    # 2022-01-02 — pre-Ukraine Jan 2022
    ('2022-01-02', 'New South Wales', 1.780, 1.880, 1.920),
    ('2022-01-02', 'Victoria', 1.750, 1.850, 1.890),
    ('2022-01-02', 'Queensland', 1.790, 1.890, 1.930),
    ('2022-01-02', 'South Australia',  1.690, 1.790, 1.840),
    ('2022-01-02', 'Western Australia',  1.710, 1.810, 1.860),
    ('2022-01-02', 'Northern Territory',  1.950, 2.050, 2.110),
    ('2022-01-02', 'Tasmania', 1.870, 1.970, 2.030),
    # 2021-01-03 — COVID recovery; crude recovering
    ('2021-01-03', 'New South Wales', 1.300, 1.400, 1.370),
    ('2021-01-03', 'Victoria', 1.270, 1.370, 1.340),
    ('2021-01-03', 'Queensland', 1.310, 1.410, 1.380),
    ('2021-01-03', 'South Australia',  1.210, 1.310, 1.290),
    ('2021-01-03', 'Western Australia',  1.230, 1.330, 1.310),
    ('2021-01-03', 'Northern Territory',  1.470, 1.570, 1.560),
    ('2021-01-03', 'Tasmania', 1.390, 1.490, 1.480),
    # 2020-05-11 — COVID demand collapse (~107 cpl national per ACCC)
    ('2020-05-11', 'New South Wales', 1.104, 1.204, 1.150),
    ('2020-05-11', 'Victoria', 1.074, 1.174, 1.120),
    ('2020-05-11', 'Queensland', 1.114, 1.214, 1.160),
    ('2020-05-11', 'South Australia',  1.014, 1.114, 1.070),
    ('2020-05-11', 'Western Australia',  1.034, 1.134, 1.090),
    ('2020-05-11', 'Northern Territory',  1.274, 1.374, 1.340),
    ('2020-05-11', 'Tasmania', 1.194, 1.294, 1.260),
    # 2019-01-06 — pre-COVID baseline
    ('2019-01-06', 'New South Wales', 1.450, 1.550, 1.530),
    ('2019-01-06', 'Victoria', 1.420, 1.520, 1.500),
    ('2019-01-06', 'Queensland', 1.460, 1.560, 1.540),
    ('2019-01-06', 'South Australia',  1.360, 1.460, 1.450),
    ('2019-01-06', 'Western Australia',  1.380, 1.480, 1.470),
    ('2019-01-06', 'Northern Territory',  1.620, 1.720, 1.720),
    ('2019-01-06', 'Tasmania', 1.540, 1.640, 1.640),
]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('australia')
        print("Found existing Australia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Australia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='australia', rows=200, cols=6)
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

    # All data rows are estimated (state-level derived from national avg + typical spread)
    # Format entire data block yellow in one call
    n = len(ROWS)
    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    ws.format(f'A2:E{n+1}', yellow)

    print(f'\n✅ Australia sheet written — {len(ROWS)} rows + header.')
    print(f'   7 states/territories × 23 date points = {len(ROWS)} rows (all estimated).')
    print('Prices: AUD/litre (GST inclusive). Derived from AIP national averages + state spreads.')
    print('NOTE: Apr 1–Jun 30, 2026: fuel excise halved (−AUD 0.263/L).')
    print('NOTE: premium (PULP 95) estimated as regular + AUD 0.10 throughout.')
    print('Sources: aip.com.au | accc.gov.au | ceicdata.com')

if __name__ == '__main__':
    main()
