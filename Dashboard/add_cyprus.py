"""
add_cyprus.py
Creates/overwrites the Cyprus sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Cyprus, in EUR per litre.

Cyprus fuel pricing structure:
  Cyprus joined the EU in May 2004 and the Eurozone in January 2008.
  It is covered by the EC Weekly Oil Bulletin. There is no government
  price cap on motor fuel; prices are market-driven.

  The EC surveys pump prices weekly (Monday) and Cyprus reports
  Unleaded 95 (E10) and diesel as national averages. Cyprus consistently
  ranks among the lower-priced EU members for fuel (~14% below EU avg
  for petrol as of mid-2026), partly due to lower excise duty rates
  relative to northern EU members.

  Cyprus has no domestic oil production and imports all fuel,
  primarily from Mediterranean refineries (Greece, Israel, Egypt).
  Prices therefore track Brent crude and Mediterranean spot crack
  spreads, with moderate local tax amplification.

  Grades tracked:
    Euro 95 (E10, Unleaded 95) — standard petrol → 'regular'
    Premium 98 (E5, Unleaded 98) — not separately tracked by EC;
      estimated as regular + EUR 0.10 throughout → 'premium'
    Auto Diesel (EN 590) — standard diesel → 'diesel'

  NOTE: premium (RON 98) is not tracked by the EC Oil Bulletin for
    Cyprus. Estimated as regular + EUR 0.10 throughout.

  Historical EC data for Cyprus: from January 2005 (1,068 weekly data
    points). All-time petrol min: €0.74/L; max: €1.83/L.
    All-time diesel min: €0.72/L; max: €1.99/L.

Key price events:
  2020-04-27: Petrol all-time low ~€0.74/L (COVID-19 demand collapse)
  2020-05-04: Diesel all-time low ~€0.72/L (COVID-19 demand collapse)
  2022-06: Petrol all-time high ~€1.83/L (Ukraine war + energy crisis)
  2022-07: Diesel all-time high ~€1.99/L (Ukraine war diesel premium)
  2026-05-04: Diesel recent high €1.890/L (Hormuz crisis)
  2026-05-25: Petrol recent high €1.591/L (Hormuz easing)

Currency: EUR per litre (EC Oil Bulletin — Cyprus national average).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Cyprus (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Cyprus national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = Unleaded 95 (E10); premium = est. as regular + EUR 0.10;
# diesel = Auto Diesel (EN 590).
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from EC historical averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 1.591, 1.691, 1.803),
    ('2026-05-18', 1.564, 1.664, 1.818),
    ('2026-05-11', 1.563, 1.663, 1.868),
    ('2026-05-04', 1.542, 1.642, 1.890),
    ('2026-04-27', 1.532, 1.632, 1.890),
    ('2026-04-20', 1.531, 1.631, 1.868),
    ('2026-04-13', 1.520, 1.620, 1.844),
    ('2026-04-06', 1.513, 1.613, 1.844),
    ('2026-03-30', 1.579, 1.679, 1.843),
    ('2026-03-23', 1.486, 1.586, 1.703),
    ('2026-03-16', 1.424, 1.524, 1.589),
    ('2026-03-09', 1.347, 1.447, 1.462),
    ('2026-03-02', 1.318, 1.418, 1.418),
    ('2026-02-23', 1.312, 1.412, 1.406),
    ('2026-02-16', 1.312, 1.412, 1.405),
    ('2026-02-09', 1.312, 1.412, 1.392),
    ('2026-02-02', 1.313, 1.413, 1.383),
    ('2026-01-26', 1.316, 1.416, 1.379),
    ('2026-01-19', 1.319, 1.419, 1.381),
    ('2026-01-12', 1.324, 1.424, 1.386),
    ('2026-01-05', 1.331, 1.431, 1.401),
    ('2025-12-29', 1.336, 1.436, 1.417),
    ('2025-12-22', 1.341, 1.441, 1.437),
    ('2025-12-15', 1.343, 1.443, 1.456),
    ('2025-12-08', 1.343, 1.443, 1.473),
    ('2025-12-01', 1.342, 1.442, 1.475),
    ('2025-11-24', 1.342, 1.442, 1.469),
    ('2025-11-17', 1.338, 1.438, 1.453),
    ('2025-11-10', 1.338, 1.438, 1.439),
    ('2025-11-03', 1.339, 1.439, 1.429),
    ('2025-10-27', 1.340, 1.440, 1.428),
    ('2025-10-20', 1.346, 1.446, 1.435),
    ('2025-10-13', 1.353, 1.453, 1.443),
    ('2025-10-06', 1.354, 1.454, 1.444),
    ('2025-09-29', 1.354, 1.454, 1.443),
    ('2025-09-22', 1.350, 1.450, 1.440),
    ('2025-09-15', 1.349, 1.449, 1.440),
    ('2025-09-08', 1.349, 1.449, 1.441),
    ('2025-09-01', 1.349, 1.449, 1.444),
    ('2025-08-25', 1.350, 1.450, 1.448),
    ('2025-08-18', 1.350, 1.450, 1.451),
    ('2025-08-11', 1.350, 1.450, 1.452),
    ('2025-08-04', 1.356, 1.456, 1.457),
    ('2025-07-28', 1.362, 1.462, 1.456),
    ('2025-07-21', 1.362, 1.462, 1.454),
    ('2025-07-14', 1.366, 1.466, 1.449),
    ('2025-07-07', 1.367, 1.467, 1.437),
    ('2025-06-30', 1.370, 1.470, 1.438),
    ('2025-06-23', 1.348, 1.448, 1.408),
    ('2025-06-16', 1.339, 1.439, 1.391),
    ('2025-06-09', 1.339, 1.439, 1.391),
    ('2025-06-02', 1.335, 1.435, 1.395),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.370, 1.470, 1.470),  # est — Q1 2025 (annual avg ~1.35/1.46)
    ('2024-07-01', 1.380, 1.480, 1.470),  # est — mid-2024 (stable period)
    ('2024-01-08', 1.430, 1.530, 1.520),  # est — Jan 2024
    ('2023-07-03', 1.520, 1.620, 1.680),  # est — mid-2023 (elevated post-Ukraine)
    ('2023-01-02', 1.650, 1.750, 1.840),  # est — Jan 2023 (still elevated)
    ('2022-07-04', 1.780, 1.880, 1.990),  # est — Ukraine war diesel peak (~max)
    ('2022-06-06', 1.790, 1.890, 1.950),  # est — near petrol all-time high
    ('2022-01-03', 1.350, 1.450, 1.500),  # est — pre-Ukraine Jan 2022
    ('2021-01-04', 1.100, 1.200, 1.060),  # est — COVID recovery
    ('2020-05-04', 0.800, 0.900, 0.720),  # est — COVID low; diesel near all-time min
    ('2020-04-27', 0.740, 0.840, 0.750),  # est — petrol near all-time min
    ('2019-01-07', 1.120, 1.220, 1.060),  # est — pre-COVID stable
    ('2018-10-08', 1.320, 1.420, 1.280),  # est — 2018 oil price peak (Iran sanctions)
    ('2018-01-08', 1.070, 1.170, 0.990),  # est — pre-spike
    ('2017-01-09', 0.970, 1.070, 0.880),  # est — low oil era
    ('2016-01-04', 0.880, 0.980, 0.810),  # est — post-oil-crash low
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('cyprus')
        print("Found existing Cyprus sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Cyprus sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='cyprus', rows=120, cols=6)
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
    print(f'\n✅ Cyprus sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin via fuel-prices.eu); {len(ROWS) - confirmed} rows estimated.')
    print('Prices: EUR/litre (EC Oil Bulletin — Cyprus national average).')
    print('NOTE: premium (Unleaded 98) estimated as regular + EUR 0.10 throughout.')
    print('NOTE: EC data for Cyprus starts January 2005.')
    print('NOTE: All-time petrol min €0.74 (~Apr 2020); max €1.83 (~Jun 2022).')
    print('NOTE: All-time diesel min €0.72 (~May 2020); max €1.99 (~Jul 2022).')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Cyprus')

if __name__ == '__main__':
    main()
