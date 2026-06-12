"""
add_luxembourg.py
Creates/overwrites the Luxembourg sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Luxembourg, in EUR per litre.

Luxembourg fuel pricing structure:
  Luxembourg is an EU founding member and uses the EUR. It is covered by
  the EC Weekly Oil Bulletin from 2016. Fuel prices are partly regulated:
  the government (Ministère de l'Économie) sets maximum retail prices
  for petrol and diesel using a regulatory mechanism linked to import
  costs. Prices change weekly.

  Luxembourg is famous for being one of the cheapest fuel countries in
  the EU and Western Europe, due to significantly lower fuel excise duty
  than France, Germany, or Belgium. This attracts substantial cross-border
  fuel tourism from all three neighbours.

  Grades tracked:
    Super 95 (E10, Euro 95) — standard petrol → 'regular'
    Super 98 (E5, Euro 98) — premium; est. as regular + EUR 0.12 → 'premium'
    Diesel (EN 590)        → 'diesel'

  NOTE: 9 weeks (Jan 5 – Mar 2, 2026) are estimated (yellow) due to
    a gap in fetched data; all other recent weeks are confirmed from
    fuel-prices.eu (EC Oil Bulletin).

Key price events:
  2026-04-06: Diesel reached €2.186/L (Hormuz crisis; near/at all-time high)
  2026-05-18: Euro 95 reached €1.824/L (near all-time high for petrol)
  2026-05-25: Euro 95 €1.814/L; diesel €1.840/L

Currency: EUR per litre (EC Oil Bulletin — Luxembourg national average).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Luxembourg (CC BY 4.0) — data confirmed except Jan–Mar 2026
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
    # ── Confirmed rows (EC Oil Bulletin, fuel-prices.eu) ─────────────────────
    ('2026-05-25', 1.814, 1.934, 1.840),
    ('2026-05-18', 1.824, 1.944, 1.815),
    ('2026-05-11', 1.789, 1.909, 1.837),
    ('2026-05-04', 1.798, 1.918, 1.912),
    ('2026-04-27', 1.759, 1.879, 1.871),
    ('2026-04-20', 1.721, 1.841, 1.872),
    ('2026-04-13', 1.721, 1.841, 2.007),
    ('2026-04-06', 1.758, 1.878, 2.186),
    ('2026-03-30', 1.700, 1.820, 2.005),
    ('2026-03-23', 1.727, 1.847, 2.006),
    ('2026-03-16', 1.654, 1.774, 1.780),
    ('2026-03-09', 1.567, 1.687, 1.772),
    # ── Estimated rows (Jan 5 – Mar 2, 2026; gap in fetched data) ─────────────
    ('2026-03-02', 1.545, 1.665, 1.700),  # est — Hormuz crisis building
    ('2026-02-23', 1.525, 1.645, 1.600),  # est
    ('2026-02-16', 1.498, 1.618, 1.500),  # est
    ('2026-02-09', 1.480, 1.600, 1.470),  # est
    ('2026-02-02', 1.462, 1.582, 1.440),  # est
    ('2026-01-26', 1.445, 1.565, 1.415),  # est
    ('2026-01-19', 1.420, 1.540, 1.395),  # est
    ('2026-01-12', 1.405, 1.525, 1.380),  # est
    ('2026-01-05', 1.398, 1.518, 1.376),  # est
    # ── Confirmed rows continue (Dec 2025 – Jun 2025) ─────────────────────────
    ('2025-12-29', 1.392, 1.512, 1.373),
    ('2025-12-22', 1.392, 1.512, 1.373),
    ('2025-12-15', 1.449, 1.569, 1.412),
    ('2025-12-08', 1.449, 1.569, 1.412),
    ('2025-12-01', 1.474, 1.594, 1.457),
    ('2025-11-24', 1.508, 1.628, 1.532),
    ('2025-11-17', 1.535, 1.655, 1.472),
    ('2025-11-10', 1.496, 1.616, 1.508),
    ('2025-11-03', 1.480, 1.600, 1.452),
    ('2025-10-27', 1.473, 1.593, 1.452),
    ('2025-10-20', 1.473, 1.593, 1.393),
    ('2025-10-13', 1.473, 1.593, 1.412),
    ('2025-10-06', 1.491, 1.611, 1.430),
    ('2025-09-29', 1.491, 1.611, 1.454),
    ('2025-09-22', 1.491, 1.611, 1.424),
    ('2025-09-15', 1.478, 1.598, 1.424),
    ('2025-09-08', 1.478, 1.598, 1.441),
    ('2025-09-01', 1.478, 1.598, 1.417),
    ('2025-08-25', 1.458, 1.578, 1.417),
    ('2025-08-18', 1.458, 1.578, 1.409),
    ('2025-08-11', 1.458, 1.578, 1.423),
    ('2025-08-04', 1.481, 1.601, 1.439),
    ('2025-07-28', 1.456, 1.576, 1.439),
    ('2025-07-21', 1.456, 1.576, 1.442),
    ('2025-07-14', 1.456, 1.576, 1.479),
    ('2025-07-07', 1.442, 1.562, 1.456),
    ('2025-06-30', 1.461, 1.581, 1.413),
    ('2025-06-23', 1.511, 1.631, 1.475),
    ('2025-06-16', 1.458, 1.578, 1.392),
    ('2025-06-09', 1.458, 1.578, 1.364),
    ('2025-06-02', 1.458, 1.578, 1.376),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.530, 1.650, 1.500),  # est
    ('2024-07-01', 1.530, 1.650, 1.490),  # est
    ('2024-01-08', 1.550, 1.670, 1.510),  # est
    ('2023-07-03', 1.580, 1.700, 1.560),  # est
    ('2023-01-02', 1.620, 1.740, 1.620),  # est
    ('2022-07-04', 1.750, 1.870, 1.760),  # est — Ukraine war peak
    ('2022-01-03', 1.370, 1.490, 1.350),  # est
    ('2021-01-04', 1.060, 1.180, 1.020),  # est
    ('2020-05-04', 0.910, 1.030, 0.870),  # est — COVID low
    ('2019-01-07', 1.120, 1.240, 1.080),  # est
    ('2018-10-01', 1.280, 1.400, 1.270),  # est
    ('2018-01-08', 1.020, 1.140, 1.000),  # est
    ('2017-01-09', 0.980, 1.100, 0.940),  # est
    ('2016-01-04', 0.920, 1.040, 0.870),  # est
]

# Rows 12–20 are estimated (Jan 5 – Mar 2, 2026); rows 52+ are historical
YELLOW_ROWS = list(range(12, 21)) + list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('luxembourg')
        print("Found existing Luxembourg sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Luxembourg sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='luxembourg', rows=120, cols=6)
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

    print(f'\n✅ Luxembourg sheet written — {len(ROWS)} rows + header.')
    print(f'   43 rows confirmed (EC Oil Bulletin); 9 rows estimated (Jan–Mar 2026 gap); {len(ROWS)-52} rows historical.')
    print('Prices: EUR/litre (EC Oil Bulletin — Luxembourg national average).')
    print('NOTE: premium (Super 98) estimated as regular + EUR 0.12 throughout.')
    print('NOTE: Luxembourg has lowest fuel taxes in Benelux — significant cross-border fuel tourism.')
    print('NOTE: Diesel Hormuz peak €2.186 (Apr 6, 2026); petrol peak €1.824 (May 18, 2026).')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Luxembourg | Ministère de l\'Économie')

if __name__ == '__main__':
    main()
