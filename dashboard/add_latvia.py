"""
add_latvia.py
Creates/overwrites the Latvia sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Latvia, in EUR per litre.

Latvia fuel pricing structure:
  Latvia joined the EU in May 2004 and the Eurozone on 1 January 2014
  (replacing the Latvian Lats, LVL). It is covered by the EC Weekly Oil
  Bulletin from 2016. Fuel prices are market-driven with no price cap.

  Latvia tends to have higher-than-average EU fuel prices due to:
  - High fuel excise duty (above EU minimum)
  - Geographic position (long import route from Baltic Sea)
  - Relatively high VAT on fuel

  Grades tracked:
    Euro 95 (E10) — standard petrol → 'regular'
    Euro 98 (E5)  — premium; est. as regular + EUR 0.10 → 'premium'
    Auto Diesel (EN 590) → 'diesel'

Key price events:
  2026-04-13: Diesel reached €2.124/L (Hormuz crisis; near all-time high)
  2026-03-30: Petrol reached €1.869/L (Hormuz crisis peak for petrol)
  2026-05-25: Euro 95 €1.879/L; diesel €1.892/L

Currency: EUR per litre (EC Oil Bulletin — Latvia national average).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Latvia (CC BY 4.0) — 52-week history confirmed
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
    ('2026-05-25', 1.879, 1.979, 1.892),
    ('2026-05-18', 1.860, 1.960, 1.902),
    ('2026-05-11', 1.846, 1.946, 1.960),
    ('2026-05-04', 1.784, 1.884, 1.921),
    ('2026-04-27', 1.784, 1.884, 1.921),
    ('2026-04-20', 1.791, 1.891, 2.006),
    ('2026-04-13', 1.833, 1.933, 2.124),
    ('2026-04-06', 1.838, 1.938, 2.056),
    ('2026-03-30', 1.869, 1.969, 2.048),
    ('2026-03-23', 1.791, 1.891, 2.023),
    ('2026-03-16', 1.677, 1.777, 1.919),
    ('2026-03-09', 1.633, 1.733, 1.793),
    ('2026-03-02', 1.550, 1.650, 1.548),
    ('2026-02-23', 1.532, 1.632, 1.528),
    ('2026-02-16', 1.528, 1.628, 1.523),
    ('2026-02-09', 1.523, 1.623, 1.520),
    ('2026-02-02', 1.514, 1.614, 1.508),
    ('2026-01-26', 1.501, 1.601, 1.494),
    ('2026-01-19', 1.499, 1.599, 1.481),
    ('2026-01-12', 1.500, 1.600, 1.482),
    ('2026-01-05', 1.507, 1.607, 1.490),
    ('2025-12-29', 1.495, 1.595, 1.477),
    ('2025-12-22', 1.498, 1.598, 1.479),
    ('2025-12-15', 1.519, 1.619, 1.501),
    ('2025-12-08', 1.543, 1.643, 1.524),
    ('2025-12-01', 1.566, 1.666, 1.548),
    ('2025-11-24', 1.579, 1.679, 1.561),
    ('2025-11-17', 1.542, 1.642, 1.522),
    ('2025-11-10', 1.542, 1.642, 1.522),
    ('2025-11-03', 1.543, 1.643, 1.524),
    ('2025-10-27', 1.539, 1.639, 1.515),
    ('2025-10-20', 1.536, 1.636, 1.512),
    ('2025-10-13', 1.541, 1.641, 1.521),
    ('2025-10-06', 1.535, 1.635, 1.517),
    ('2025-09-29', 1.538, 1.638, 1.518),
    ('2025-09-22', 1.542, 1.642, 1.523),
    ('2025-09-15', 1.538, 1.638, 1.519),
    ('2025-09-08', 1.539, 1.639, 1.521),
    ('2025-09-01', 1.521, 1.621, 1.443),
    ('2025-08-25', 1.517, 1.617, 1.506),
    ('2025-08-18', 1.535, 1.635, 1.517),
    ('2025-08-11', 1.542, 1.642, 1.523),
    ('2025-08-04', 1.560, 1.660, 1.554),
    ('2025-07-28', 1.575, 1.675, 1.565),
    ('2025-07-21', 1.579, 1.679, 1.562),
    ('2025-07-14', 1.574, 1.674, 1.556),
    ('2025-07-07', 1.581, 1.681, 1.538),
    ('2025-06-30', 1.591, 1.691, 1.541),
    ('2025-06-23', 1.534, 1.634, 1.478),
    ('2025-06-16', 1.533, 1.633, 1.480),
    ('2025-06-09', 1.537, 1.637, 1.458),
    ('2025-06-02', 1.538, 1.638, 1.463),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.570, 1.670, 1.550),  # est — Q1 2025
    ('2024-07-01', 1.570, 1.670, 1.560),  # est — mid-2024
    ('2024-01-08', 1.620, 1.720, 1.600),  # est
    ('2023-07-03', 1.620, 1.720, 1.620),  # est
    ('2023-01-02', 1.680, 1.780, 1.700),  # est
    ('2022-07-04', 1.860, 1.960, 1.890),  # est — Ukraine war peak
    ('2022-01-03', 1.400, 1.500, 1.380),  # est — pre-Ukraine
    ('2021-01-04', 1.090, 1.190, 1.060),  # est — COVID recovery
    ('2020-05-04', 0.870, 0.970, 0.830),  # est — COVID low
    ('2019-01-07', 1.160, 1.260, 1.140),  # est
    ('2018-10-01', 1.360, 1.460, 1.340),  # est — 2018 oil spike
    ('2018-01-08', 1.090, 1.190, 1.060),  # est
    ('2017-01-09', 1.030, 1.130, 1.000),  # est
    ('2016-01-04', 0.920, 1.020, 0.890),  # est — post-oil-crash low
]

YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('latvia')
        print("Found existing Latvia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Latvia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='latvia', rows=120, cols=6)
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
    print(f'\n✅ Latvia sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(ROWS) - confirmed} rows estimated.')
    print('Prices: EUR/litre (EC Oil Bulletin — Latvia national average).')
    print('NOTE: premium (Euro 98) estimated as regular + EUR 0.10 throughout.')
    print('NOTE: Diesel Hormuz peak €2.124 (Apr 13, 2026); petrol peak €1.869 (Mar 30, 2026).')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Latvia')

if __name__ == '__main__':
    main()
