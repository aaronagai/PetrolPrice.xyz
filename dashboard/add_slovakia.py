"""
add_slovakia.py
Creates/overwrites the Slovakia sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Slovakia, in EUR per litre.

Slovakia fuel pricing structure:
  Slovakia joined the EU in May 2004 and the Eurozone on 1 January 2009.
  It is covered by the EC Weekly Oil Bulletin. Fuel prices are
  market-driven with no government price cap.

  Slovakia ranks mid-range in EU for fuel prices, similar to Czech Republic
  and Hungary. It borders Austria, Czech Republic, Hungary, Poland, Ukraine.

  Grades tracked:
    Euro 95 (E10) — standard petrol → 'regular'
    Euro 98 (E5)  — premium; est. as regular + EUR 0.12 → 'premium'
    Auto Diesel (EN 590) → 'diesel'

  NOTE: 9 weeks (Jan 5 – Mar 2, 2026) are estimated (yellow) due to
    a gap in fetched data; all other recent weeks are confirmed from
    fuel-prices.eu (EC Oil Bulletin).

Key price events:
  2026-05-04: Diesel reached €1.849/L (Hormuz crisis peak for diesel)
  2026-05-25: Euro 95 €1.801/L; diesel €1.718/L (easing from peak)

Currency: EUR per litre (EC Oil Bulletin — Slovakia national average).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Slovakia (CC BY 4.0) — data confirmed except Jan–Mar 2026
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
    ('2026-05-25', 1.801, 1.921, 1.718),
    ('2026-05-18', 1.776, 1.896, 1.710),
    ('2026-05-11', 1.768, 1.888, 1.770),
    ('2026-05-04', 1.777, 1.897, 1.849),
    ('2026-04-27', 1.688, 1.808, 1.787),
    ('2026-04-20', 1.694, 1.814, 1.772),
    ('2026-04-13', 1.669, 1.789, 1.750),
    ('2026-04-06', 1.665, 1.785, 1.751),
    ('2026-03-30', 1.577, 1.697, 1.687),
    ('2026-03-23', 1.531, 1.651, 1.573),
    ('2026-03-16', 1.524, 1.644, 1.528),
    ('2026-03-09', 1.487, 1.607, 1.483),
    # ── Estimated rows (Jan 5 – Mar 2, 2026; gap in fetched data) ─────────────
    ('2026-03-02', 1.484, 1.604, 1.470),  # est
    ('2026-02-23', 1.480, 1.600, 1.462),  # est
    ('2026-02-16', 1.475, 1.595, 1.455),  # est
    ('2026-02-09', 1.472, 1.592, 1.450),  # est
    ('2026-02-02', 1.470, 1.590, 1.440),  # est
    ('2026-01-26', 1.468, 1.588, 1.430),  # est
    ('2026-01-19', 1.467, 1.587, 1.420),  # est
    ('2026-01-12', 1.465, 1.585, 1.415),  # est
    ('2026-01-05', 1.461, 1.581, 1.409),  # est
    # ── Confirmed rows continue (Dec 2025 – Jun 2025) ─────────────────────────
    ('2025-12-29', 1.449, 1.569, 1.400),
    ('2025-12-22', 1.454, 1.574, 1.408),
    ('2025-12-15', 1.482, 1.602, 1.432),
    ('2025-12-08', 1.499, 1.619, 1.454),
    ('2025-12-01', 1.512, 1.632, 1.491),
    ('2025-11-24', 1.548, 1.668, 1.517),
    ('2025-11-17', 1.532, 1.652, 1.514),
    ('2025-11-10', 1.515, 1.635, 1.463),
    ('2025-11-03', 1.519, 1.639, 1.467),
    ('2025-10-27', 1.480, 1.600, 1.428),
    ('2025-10-20', 1.500, 1.620, 1.429),
    ('2025-10-13', 1.513, 1.633, 1.453),
    ('2025-10-06', 1.516, 1.636, 1.470),
    ('2025-09-29', 1.522, 1.642, 1.459),
    ('2025-09-22', 1.530, 1.650, 1.458),
    ('2025-09-15', 1.544, 1.664, 1.459),
    ('2025-09-08', 1.528, 1.648, 1.448),
    ('2025-09-01', 1.516, 1.636, 1.434),
    ('2025-08-25', 1.501, 1.621, 1.419),
    ('2025-08-18', 1.504, 1.624, 1.422),
    ('2025-08-11', 1.524, 1.644, 1.465),
    ('2025-08-04', 1.512, 1.632, 1.484),
    ('2025-07-28', 1.511, 1.631, 1.483),
    ('2025-07-21', 1.490, 1.610, 1.464),
    ('2025-07-14', 1.496, 1.616, 1.462),
    ('2025-07-07', 1.499, 1.619, 1.441),
    ('2025-06-30', 1.538, 1.658, 1.453),
    ('2025-06-23', 1.532, 1.652, 1.428),
    ('2025-06-16', 1.495, 1.615, 1.393),
    ('2025-06-09', 1.496, 1.616, 1.393),
    ('2025-06-02', 1.505, 1.625, 1.393),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.580, 1.700, 1.520),  # est
    ('2024-07-01', 1.560, 1.680, 1.510),  # est
    ('2024-01-08', 1.600, 1.720, 1.570),  # est
    ('2023-07-03', 1.620, 1.740, 1.590),  # est
    ('2023-01-02', 1.680, 1.800, 1.680),  # est
    ('2022-07-04', 1.810, 1.930, 1.830),  # est — Ukraine war peak
    ('2022-01-03', 1.380, 1.500, 1.360),  # est
    ('2021-01-04', 1.060, 1.180, 1.020),  # est
    ('2020-05-04', 0.880, 1.000, 0.820),  # est — COVID low
    ('2019-01-07', 1.120, 1.240, 1.080),  # est
    ('2018-10-01', 1.310, 1.430, 1.280),  # est
    ('2018-01-08', 1.060, 1.180, 1.030),  # est
    ('2017-01-09', 1.010, 1.130, 0.980),  # est
    ('2016-01-04', 0.940, 1.060, 0.900),  # est
]

# Rows 12–20 are estimated (Jan 5 – Mar 2, 2026); rows 52+ are historical estimates
YELLOW_ROWS = list(range(12, 21)) + list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('slovakia')
        print("Found existing Slovakia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Slovakia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='slovakia', rows=120, cols=6)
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

    confirmed = 52 - 9  # 43 confirmed, 9 estimated in recent weeks
    print(f'\n✅ Slovakia sheet written — {len(ROWS)} rows + header.')
    print(f'   43 rows confirmed (EC Oil Bulletin); 9 rows estimated (Jan–Mar 2026 gap); {len(ROWS) - 52} rows historical.')
    print('Prices: EUR/litre (EC Oil Bulletin — Slovakia national average).')
    print('NOTE: premium (Euro 98) estimated as regular + EUR 0.12 throughout.')
    print('NOTE: Jan 5 – Mar 2, 2026 estimated (yellow); all other recent weeks confirmed.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Slovakia')

if __name__ == '__main__':
    main()
