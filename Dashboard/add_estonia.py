"""
add_estonia.py
Creates/overwrites the Estonia sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Estonia, in EUR per litre.

Estonia fuel pricing structure:
  Estonia joined the EU in May 2004 and the Eurozone on 1 January 2011
  (replacing the Estonian Kroon, EEK). It is covered by the EC Weekly
  Oil Bulletin from 2016. Fuel prices are market-driven, no price cap.

  Estonia typically has higher fuel prices than southern/western EU
  due to its northern location, high fuel excise duty, and
  dependency on supply through Baltic Sea ports.

  Grades tracked:
    Euro 95 (E10) — standard petrol → 'regular'
    Euro 98 (E5)  — premium; est. as regular + EUR 0.10 → 'premium'
    Auto Diesel (EN 590) → 'diesel'

Key price events:
  2026-04-13: Diesel reached €2.058/L (Hormuz crisis peak)
  2026-04-06: Diesel €2.034/L
  2025-08-25: Unusual gasoline spike €1.642/L (summer peak)
  2026-05-25: Euro 95 €1.812/L; diesel €1.802/L

Currency: EUR per litre (EC Oil Bulletin — Estonia national average).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Estonia (CC BY 4.0) — 52-week history confirmed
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
    ('2026-05-25', 1.812, 1.912, 1.802),
    ('2026-05-18', 1.788, 1.888, 1.818),
    ('2026-05-11', 1.754, 1.854, 1.847),
    ('2026-05-04', 1.772, 1.872, 1.866),
    ('2026-04-27', 1.712, 1.812, 1.815),
    ('2026-04-20', 1.717, 1.817, 1.878),
    ('2026-04-13', 1.742, 1.842, 2.058),
    ('2026-04-06', 1.775, 1.875, 2.034),
    ('2026-03-30', 1.730, 1.830, 2.012),
    ('2026-03-23', 1.777, 1.877, 1.974),
    ('2026-03-16', 1.654, 1.754, 1.775),
    ('2026-03-09', 1.587, 1.687, 1.688),
    ('2026-03-02', 1.476, 1.576, 1.428),
    ('2026-02-23', 1.453, 1.553, 1.391),
    ('2026-02-16', 1.466, 1.566, 1.439),
    ('2026-02-09', 1.450, 1.550, 1.414),
    ('2026-02-02', 1.425, 1.525, 1.396),
    ('2026-01-26', 1.420, 1.520, 1.390),
    ('2026-01-19', 1.445, 1.545, 1.386),
    ('2026-01-12', 1.429, 1.529, 1.339),
    ('2026-01-05', 1.448, 1.548, 1.354),
    ('2025-12-29', 1.463, 1.563, 1.363),
    ('2025-12-22', 1.486, 1.586, 1.393),
    ('2025-12-15', 1.486, 1.586, 1.393),
    ('2025-12-08', 1.491, 1.591, 1.407),
    ('2025-12-01', 1.546, 1.646, 1.474),
    ('2025-11-24', 1.546, 1.646, 1.474),
    ('2025-11-17', 1.536, 1.636, 1.454),
    ('2025-11-10', 1.526, 1.626, 1.434),
    ('2025-11-03', 1.508, 1.608, 1.358),
    ('2025-10-27', 1.415, 1.515, 1.278),
    ('2025-10-20', 1.428, 1.528, 1.327),
    ('2025-10-13', 1.420, 1.520, 1.298),
    ('2025-10-06', 1.444, 1.544, 1.301),
    ('2025-09-29', 1.415, 1.515, 1.287),
    ('2025-09-22', 1.421, 1.521, 1.282),
    ('2025-09-15', 1.428, 1.528, 1.300),
    ('2025-09-08', 1.434, 1.534, 1.307),
    ('2025-09-01', 1.561, 1.661, 1.391),
    ('2025-08-25', 1.642, 1.742, 1.463),
    ('2025-08-18', 1.605, 1.705, 1.435),
    ('2025-08-11', 1.602, 1.702, 1.474),
    ('2025-08-04', 1.599, 1.699, 1.479),
    ('2025-07-28', 1.616, 1.716, 1.516),
    ('2025-07-21', 1.618, 1.718, 1.518),
    ('2025-07-14', 1.597, 1.697, 1.497),
    ('2025-07-07', 1.592, 1.692, 1.452),
    ('2025-06-30', 1.566, 1.666, 1.459),
    ('2025-06-23', 1.614, 1.714, 1.507),
    ('2025-06-16', 1.563, 1.663, 1.403),
    ('2025-06-09', 1.574, 1.674, 1.404),
    ('2025-06-02', 1.578, 1.678, 1.399),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.620, 1.720, 1.570),  # est
    ('2024-07-01', 1.650, 1.750, 1.600),  # est
    ('2024-01-08', 1.680, 1.780, 1.630),  # est
    ('2023-07-03', 1.680, 1.780, 1.630),  # est
    ('2023-01-02', 1.730, 1.830, 1.720),  # est
    ('2022-07-04', 1.940, 2.040, 1.960),  # est — Ukraine war peak
    ('2022-01-03', 1.430, 1.530, 1.390),  # est
    ('2021-01-04', 1.090, 1.190, 1.020),  # est — COVID recovery
    ('2020-05-04', 0.860, 0.960, 0.790),  # est — COVID low
    ('2019-01-07', 1.120, 1.220, 1.070),  # est
    ('2018-10-01', 1.360, 1.460, 1.310),  # est
    ('2018-01-08', 1.060, 1.160, 1.010),  # est
    ('2017-01-09', 1.000, 1.100, 0.950),  # est
    ('2016-01-04', 0.910, 1.010, 0.870),  # est
]

YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('estonia')
        print("Found existing Estonia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Estonia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='estonia', rows=120, cols=6)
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

    print(f'\n✅ Estonia sheet written — {len(ROWS)} rows + header.')
    print(f'   52 rows confirmed (EC Oil Bulletin); {len(ROWS)-52} rows estimated.')
    print('Prices: EUR/litre (EC Oil Bulletin — Estonia national average).')
    print('NOTE: premium (Euro 98) estimated as regular + EUR 0.10 throughout.')
    print('NOTE: Diesel Hormuz peak €2.058 (Apr 13, 2026).')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Estonia')

if __name__ == '__main__':
    main()
