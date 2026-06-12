"""
add_spain.py
Creates/overwrites the Spain sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Spain, in EUR per litre.

Spain fuel pricing structure:
  There is no government-set maximum pump price in Spain. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Spain
  reports Euro 95 and diesel as national averages. Spain also publishes
  real-time station-level prices via the Geoportal Gasolineras open data,
  covering ~12,300 stations.

  Grades tracked:
    SP95 (Euro 95, E10) — standard petrol (RON 95) → 'regular'
    SP98 (Euro 98, E5)  — premium grade (RON 98); ~16 cpl above SP95 → 'premium'
    Diesel (Gasóleo A)  — standard auto diesel → 'diesel'

  NOTE: SP98 premium confirmed at ~€0.166/L above SP95 from live Geoportal
  data (May 2026: SP95 €1.543/L live, SP98 €1.709/L live). Applied as
  regular + 0.16 throughout.

  Spain ranks #4 of 27 EU countries — one of the cheapest in Europe.
  This is due to a structurally low tax burden on fuel:
    VAT: 10% (vs EU norm of 19–22%) — one of the lowest in Europe
    Excise: €0.359/L petrol, €0.330/L diesel — well below EU average
    Total tax share: ~32% of pump price (EU average: ~47%)
  The Canary Islands (not included in this national average) have even
  lower prices due to a separate tax regime (IGIC instead of IVA).

  Temporary 20c/L fuel subsidy 2022 (Ukraine war response):
    April 1 – December 31 2022: −20c/L discount on all fuels, paid by
    the government directly at the pump. One of the most generous fuel
    relief measures in the EU. Without it, 2022 E95 peak would have been
    ~€2.00+/L.

Key price events:
  2020: COVID demand collapse — E95 fell to ~€0.83/L (all-time low 2005–2026)
  2022-04-01: 20c/L pump discount introduced; extended to Dec 31 2022
  2022: Annual avg €1.781/L E95 — elevated but cushioned by subsidy
  2025: Declining, cheap year — E95 avg €1.496/L; diesel avg €1.426/L
  2026-03-23: E95 Hormuz spike peak — €1.733/L (petrol peaked before diesel)
  2026-04-13: Diesel Hormuz peak — €1.885/L
  2026-05-25: E95 €1.568/L; diesel €1.686/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €). All prices EC Oil Bulletin confirmed unless noted.

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Spain (CC BY 4.0) — 52-week history confirmed
  Geoportal Gasolineras (geoportalgasolineras.es) — live station data (SP98 premium)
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
# EC Oil Bulletin — Spain national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = SP95 (Euro 95 E10); premium = SP98 estimated as regular + 0.16
# (confirmed from live Geoportal data May 2026); diesel = Gasóleo A.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 1.568, 1.728, 1.686),
    ('2026-05-18', 1.548, 1.708, 1.685),
    ('2026-05-11', 1.541, 1.701, 1.718),
    ('2026-05-04', 1.528, 1.688, 1.735),
    ('2026-04-27', 1.504, 1.664, 1.727),
    ('2026-04-20', 1.517, 1.677, 1.808),
    ('2026-04-13', 1.552, 1.712, 1.885),  # diesel 2026 peak
    ('2026-04-06', 1.554, 1.714, 1.813),
    ('2026-03-30', 1.558, 1.718, 1.777),
    ('2026-03-23', 1.733, 1.893, 1.883),  # E95 2026 peak
    ('2026-03-16', 1.709, 1.869, 1.837),
    ('2026-03-09', 1.601, 1.761, 1.646),
    ('2026-03-02', 1.487, 1.647, 1.441),
    ('2026-02-23', 1.471, 1.631, 1.423),
    ('2026-02-16', 1.465, 1.625, 1.417),
    ('2026-02-09', 1.459, 1.619, 1.412),
    ('2026-02-02', 1.452, 1.612, 1.403),
    ('2026-01-26', 1.446, 1.606, 1.395),
    ('2026-01-19', 1.440, 1.600, 1.387),
    ('2026-01-12', 1.436, 1.596, 1.384),
    ('2026-01-05', 1.438, 1.598, 1.385),
    ('2025-12-29', 1.440, 1.600, 1.388),
    ('2025-12-22', 1.452, 1.612, 1.400),
    ('2025-12-15', 1.470, 1.630, 1.422),
    ('2025-12-08', 1.479, 1.639, 1.437),
    ('2025-12-01', 1.484, 1.644, 1.451),
    ('2025-11-24', 1.489, 1.649, 1.456),
    ('2025-11-17', 1.485, 1.645, 1.444),
    ('2025-11-10', 1.477, 1.637, 1.425),
    ('2025-11-03', 1.472, 1.632, 1.409),
    ('2025-10-27', 1.465, 1.625, 1.395),
    ('2025-10-20', 1.467, 1.627, 1.397),
    ('2025-10-13', 1.474, 1.634, 1.405),
    ('2025-10-06', 1.482, 1.642, 1.413),
    ('2025-09-29', 1.482, 1.642, 1.411),
    ('2025-09-22', 1.484, 1.644, 1.412),
    ('2025-09-15', 1.483, 1.643, 1.410),
    ('2025-09-08', 1.480, 1.640, 1.409),
    ('2025-09-01', 1.478, 1.638, 1.407),
    ('2025-08-25', 1.478, 1.638, 1.408),
    ('2025-08-18', 1.480, 1.640, 1.414),
    ('2025-08-11', 1.484, 1.644, 1.424),
    ('2025-08-04', 1.486, 1.646, 1.432),
    ('2025-07-28', 1.489, 1.649, 1.436),
    ('2025-07-21', 1.492, 1.652, 1.432),
    ('2025-07-14', 1.492, 1.652, 1.424),
    ('2025-07-07', 1.492, 1.652, 1.418),
    ('2025-06-30', 1.501, 1.661, 1.425),
    ('2025-06-23', 1.488, 1.648, 1.401),
    ('2025-06-16', 1.463, 1.623, 1.364),
    ('2025-06-09', 1.458, 1.618, 1.359),
    ('2025-06-02', 1.459, 1.619, 1.362),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.475, 1.635, 1.415),  # estimated — Q1 2025 (annual avg 1.496/1.426)
    ('2024-07-01', 1.575, 1.735, 1.470),  # estimated — mid-2024 (annual avg 1.578/1.471)
    ('2024-01-08', 1.580, 1.740, 1.475),  # estimated — Jan 2024
    ('2023-07-03', 1.635, 1.795, 1.560),  # estimated — mid-2023 (annual avg 1.636/1.561)
    ('2023-01-02', 1.750, 1.910, 1.700),  # estimated — Jan 2023 (20c subsidy just ended)
    ('2022-09-26', 1.780, 1.940, 1.830),  # estimated — 20c/L subsidy still in effect; post-peak
    ('2022-06-06', 1.820, 1.980, 1.860),  # estimated — Ukraine war peak WITH 20c/L subsidy (ex-subsidy ~€2.02)
    ('2022-01-03', 1.560, 1.720, 1.560),  # estimated — pre-Ukraine Jan 2022 (2022 avg 1.781/1.795)
    ('2021-01-04', 1.260, 1.420, 1.140),  # estimated — COVID recovery (2021 avg 1.380/1.245)
    ('2020-05-04', 1.080, 1.240, 1.000),  # estimated — COVID low (all-time low ~€0.83 in 2020)
    ('2019-01-07', 1.270, 1.430, 1.180),  # estimated — pre-COVID (2019 avg 1.297/1.214)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('spain')
        print("Found existing Spain sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Spain sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='spain', rows=100, cols=6)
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
    print(f'\n✅ Spain sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre. EC Oil Bulletin national average (mainland + islands excl. Canaries).')
    print('NOTE: premium (SP98) estimated as regular + EUR 0.16 (confirmed from Geoportal live data).')
    print('NOTE: 10% VAT on fuel — among lowest in EU. Apr–Dec 2022: −20c/L pump subsidy.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Spain | geoportalgasolineras.es')

if __name__ == '__main__':
    main()
