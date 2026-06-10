"""
add_slovenia.py
Creates/overwrites the Slovenia sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Slovenia, in EUR per litre.

Slovenia fuel pricing structure:
  Slovenia joined the EU in May 2004 and the Eurozone from its launch
  on 1 January 2007 (the first new Eurozone member). It is covered by
  the EC Weekly Oil Bulletin. Slovenia operates a maximum price system
  for fuel — the government (Ministry of Infrastructure) sets bi-weekly
  maximum retail prices, allowing market pricing below the cap.

  Slovenia ranks lower-middle in EU for fuel prices due to government
  maximum price intervention which limits upward spikes.

  Grades tracked:
    Euro 95 (E10, Eurosuper) — standard petrol → 'regular'
    Euro 98 (E5)             — premium; est. as regular + EUR 0.10 → 'premium'
    Auto Diesel (EN 590)     → 'diesel'

Key price events:
  2026-04-20: Diesel reached €1.874/L (Hormuz crisis peak for Slovenia)
  2026-05-25: Euro 95 €1.699/L; diesel €1.751/L

Currency: EUR per litre (EC Oil Bulletin — Slovenia national average).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Slovenia (CC BY 4.0) — 52-week history confirmed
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
    ('2026-05-25', 1.699, 1.799, 1.751),
    ('2026-05-18', 1.690, 1.790, 1.744),
    ('2026-05-11', 1.662, 1.762, 1.733),
    ('2026-05-04', 1.620, 1.720, 1.742),
    ('2026-04-27', 1.617, 1.717, 1.791),
    ('2026-04-20', 1.647, 1.747, 1.874),
    ('2026-04-13', 1.635, 1.735, 1.852),
    ('2026-04-06', 1.607, 1.707, 1.769),
    ('2026-03-30', 1.507, 1.607, 1.620),
    ('2026-03-23', 1.465, 1.565, 1.524),
    ('2026-03-16', 1.443, 1.543, 1.484),
    ('2026-03-09', 1.435, 1.535, 1.462),
    ('2026-03-02', 1.426, 1.526, 1.461),
    ('2026-02-23', 1.420, 1.520, 1.460),
    ('2026-02-16', 1.414, 1.514, 1.448),
    ('2026-02-09', 1.410, 1.510, 1.438),
    ('2026-02-02', 1.394, 1.494, 1.417),
    ('2026-01-26', 1.383, 1.483, 1.401),
    ('2026-01-19', 1.381, 1.481, 1.404),
    ('2026-01-12', 1.380, 1.480, 1.409),
    ('2026-01-05', 1.410, 1.510, 1.434),
    ('2025-12-29', 1.432, 1.532, 1.452),
    ('2025-12-22', 1.442, 1.542, 1.465),
    ('2025-12-15', 1.450, 1.550, 1.482),
    ('2025-12-08', 1.452, 1.552, 1.489),
    ('2025-12-01', 1.454, 1.554, 1.496),
    ('2025-11-24', 1.454, 1.554, 1.496),
    ('2025-11-17', 1.454, 1.554, 1.496),
    ('2025-11-10', 1.444, 1.544, 1.476),
    ('2025-11-03', 1.437, 1.537, 1.458),
    ('2025-10-27', 1.449, 1.549, 1.473),
    ('2025-10-20', 1.458, 1.558, 1.487),
    ('2025-10-13', 1.461, 1.561, 1.488),
    ('2025-10-06', 1.464, 1.564, 1.489),
    ('2025-09-29', 1.460, 1.560, 1.487),
    ('2025-09-22', 1.458, 1.558, 1.485),
    ('2025-09-15', 1.448, 1.548, 1.473),
    ('2025-09-08', 1.442, 1.542, 1.465),
    ('2025-09-01', 1.442, 1.542, 1.466),
    ('2025-08-25', 1.442, 1.542, 1.467),
    ('2025-08-18', 1.439, 1.539, 1.482),
    ('2025-08-11', 1.437, 1.537, 1.494),
    ('2025-08-04', 1.437, 1.537, 1.491),
    ('2025-07-28', 1.436, 1.536, 1.488),
    ('2025-07-21', 1.452, 1.552, 1.493),
    ('2025-07-14', 1.464, 1.564, 1.497),
    ('2025-07-07', 1.451, 1.551, 1.473),
    ('2025-06-30', 1.444, 1.544, 1.457),
    ('2025-06-23', 1.448, 1.548, 1.458),
    ('2025-06-16', 1.451, 1.551, 1.459),
    ('2025-06-09', 1.446, 1.546, 1.461),
    ('2025-06-02', 1.445, 1.545, 1.463),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.520, 1.620, 1.580),  # est
    ('2024-07-01', 1.540, 1.640, 1.560),  # est
    ('2024-01-08', 1.560, 1.660, 1.590),  # est
    ('2023-07-03', 1.590, 1.690, 1.620),  # est
    ('2023-01-02', 1.660, 1.760, 1.700),  # est
    ('2022-07-04', 1.780, 1.880, 1.830),  # est — Ukraine war peak
    ('2022-01-03', 1.330, 1.430, 1.360),  # est
    ('2021-01-04', 1.060, 1.160, 1.050),  # est — COVID recovery
    ('2020-05-04', 0.830, 0.930, 0.810),  # est — COVID low
    ('2019-01-07', 1.110, 1.210, 1.090),  # est
    ('2018-10-01', 1.310, 1.410, 1.290),  # est
    ('2018-01-08', 1.060, 1.160, 1.040),  # est
    ('2017-01-09', 1.010, 1.110, 0.990),  # est
    ('2016-01-04', 0.940, 1.040, 0.920),  # est
]

YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('slovenia')
        print("Found existing Slovenia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Slovenia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='slovenia', rows=120, cols=6)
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
    print(f'\n✅ Slovenia sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(ROWS) - confirmed} rows estimated.')
    print('Prices: EUR/litre (EC Oil Bulletin — Slovenia national average).')
    print('NOTE: premium (Euro 98) estimated as regular + EUR 0.10 throughout.')
    print('NOTE: Slovenia uses government maximum price system (bi-weekly).')
    print('NOTE: Diesel Hormuz peak €1.874 (Apr 20, 2026).')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Slovenia')

if __name__ == '__main__':
    main()
