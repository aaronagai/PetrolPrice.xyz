"""
add_austria.py
Creates/overwrites the Austria sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Austria, in EUR per litre.

Austria fuel pricing structure:
  There is no government-set maximum pump price in Austria. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Austria
  reports Euro 95 and diesel as national averages.

  Grades tracked:
    Euro 95 (E10) — standard petrol (RON 95); dominant grade → 'regular'
    Super Plus     — premium grade (RON 98, E5); ~12 cpl above E10 → 'premium'
    Diesel         — standard auto diesel → 'diesel'

  NOTE: Super Plus premium values are estimated as regular + EUR 0.12.
  The EC Oil Bulletin publishes Euro 95 and diesel only for Austria.

  Austria ranks #13 of 27 EU countries — mid-range, slightly below EU
  average for petrol. Despite bordering Germany, Austria's pump prices
  are consistently lower because it levies a lower mineral oil excise:
  €0.462/L on petrol vs Germany's €0.514/L. VAT is 20%. This price gap
  makes Austria a popular fuel tourism destination for German and Czech
  motorists crossing the border to fill up.

  Motorway access in Austria requires a vignette (€106.80/year in 2026
  for cars). Several alpine tunnels carry additional tolls (€7–€15).

Key price events:
  2020: COVID demand collapse — E95 fell to ~€1.00/L (2020 avg €1.084)
  2022-06: Ukraine war peak — E95 ~€1.93/L; diesel ~€2.05/L
  2022: Annual average €1.728/L E95 — elevated full year
  2025: Declining, stable year — E95 avg €1.519/L; diesel avg €1.536/L
  2026-04-06: Hormuz crisis — diesel all-time high €2.228/L; E95 €1.787/L
  2026-05-25: E95 €1.809/L; diesel €1.906/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €). All prices EC Oil Bulletin confirmed unless noted.

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Austria (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Austria national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = Euro 95 (E10); premium = Super Plus est. as regular + 0.12;
# diesel = standard diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 1.809, 1.929, 1.906),
    ('2026-05-18', 1.813, 1.933, 1.914),
    ('2026-05-11', 1.796, 1.916, 1.913),
    ('2026-05-04', 1.793, 1.913, 1.999),
    ('2026-04-27', 1.712, 1.832, 1.910),
    ('2026-04-20', 1.691, 1.811, 1.948),
    ('2026-04-13', 1.718, 1.838, 2.075),
    ('2026-04-06', 1.787, 1.907, 2.228),  # all-time diesel high
    ('2026-03-30', 1.879, 1.999, 2.204),
    ('2026-03-23', 1.841, 1.961, 2.109),
    ('2026-03-16', 1.743, 1.863, 1.954),
    ('2026-03-09', 1.708, 1.828, 1.898),
    ('2026-03-02', 1.515, 1.635, 1.564),
    ('2026-02-23', 1.509, 1.629, 1.546),
    ('2026-02-16', 1.478, 1.598, 1.518),
    ('2026-02-09', 1.485, 1.605, 1.529),
    ('2026-02-02', 1.482, 1.602, 1.520),
    ('2026-01-26', 1.480, 1.600, 1.509),
    ('2026-01-19', 1.455, 1.575, 1.487),
    ('2026-01-12', 1.453, 1.573, 1.477),
    ('2026-01-05', 1.470, 1.590, 1.495),
    ('2025-12-29', 1.461, 1.581, 1.492),
    ('2025-12-22', 1.471, 1.591, 1.498),
    ('2025-12-15', 1.485, 1.605, 1.515),
    ('2025-12-08', 1.487, 1.607, 1.526),
    ('2025-12-01', 1.506, 1.626, 1.568),
    ('2025-11-24', 1.539, 1.659, 1.595),
    ('2025-11-17', 1.535, 1.655, 1.575),
    ('2025-11-10', 1.522, 1.642, 1.575),
    ('2025-11-03', 1.512, 1.632, 1.531),
    ('2025-10-27', 1.515, 1.635, 1.532),
    ('2025-10-20', 1.495, 1.615, 1.496),
    ('2025-10-13', 1.503, 1.623, 1.509),
    ('2025-10-06', 1.502, 1.622, 1.514),
    ('2025-09-29', 1.512, 1.632, 1.518),
    ('2025-09-22', 1.506, 1.626, 1.514),
    ('2025-09-15', 1.510, 1.630, 1.515),
    ('2025-09-08', 1.507, 1.627, 1.517),
    ('2025-09-01', 1.501, 1.621, 1.508),
    ('2025-08-25', 1.507, 1.627, 1.516),
    ('2025-08-18', 1.498, 1.618, 1.508),
    ('2025-08-11', 1.511, 1.631, 1.524),
    ('2025-08-04', 1.533, 1.653, 1.555),
    ('2025-07-28', 1.532, 1.652, 1.545),
    ('2025-07-21', 1.526, 1.646, 1.557),
    ('2025-07-14', 1.535, 1.655, 1.560),
    ('2025-07-07', 1.526, 1.646, 1.542),
    ('2025-06-30', 1.533, 1.653, 1.538),
    ('2025-06-23', 1.556, 1.676, 1.582),
    ('2025-06-16', 1.517, 1.637, 1.506),
    ('2025-06-09', 1.490, 1.610, 1.472),
    ('2025-06-02', 1.488, 1.608, 1.467),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.550, 1.670, 1.570),  # estimated — Q1 2025 (annual avg 1.519/1.536)
    ('2024-07-01', 1.570, 1.690, 1.600),  # estimated — mid-2024 (annual avg 1.568/1.597)
    ('2024-01-08', 1.580, 1.700, 1.605),  # estimated — Jan 2024
    ('2023-07-03', 1.600, 1.720, 1.650),  # estimated — mid-2023 (annual avg 1.595/1.642)
    ('2023-01-02', 1.730, 1.850, 1.820),  # estimated — Jan 2023 (post-2022 descent)
    ('2022-09-26', 1.800, 1.920, 1.950),  # estimated — elevated post-peak
    ('2022-06-06', 1.930, 2.050, 2.050),  # estimated — Ukraine war peak (2022 avg 1.728/1.820)
    ('2022-01-03', 1.550, 1.670, 1.620),  # estimated — pre-Ukraine Jan 2022
    ('2021-01-04', 1.180, 1.300, 1.150),  # estimated — COVID recovery (2021 avg 1.283/1.237)
    ('2020-05-04', 1.000, 1.120, 0.960),  # estimated — COVID low (2020 avg 1.084/1.050)
    ('2019-01-07', 1.210, 1.330, 1.185),  # estimated — pre-COVID (2019 avg 1.238/1.206)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('austria')
        print("Found existing Austria sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Austria sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='austria', rows=100, cols=6)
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
    print(f'\n✅ Austria sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre. EC Oil Bulletin national average.')
    print('NOTE: premium (Super Plus E5) estimated as regular + EUR 0.12; no official EC series.')
    print('NOTE: Austria motorway vignette required (€106.80/year 2026); not included in fuel price.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Austria')

if __name__ == '__main__':
    main()
