"""
add_lithuania.py
Creates/overwrites the Lithuania sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Lithuania, in EUR per litre.

Lithuania fuel pricing structure:
  Lithuania joined the EU in May 2004 and the Eurozone on 1 January 2015
  (replacing the Lithuanian Litas, LTL). It is covered by the EC Weekly
  Oil Bulletin from 2016. Fuel prices are market-driven with no price cap.

  Lithuania ranks toward the higher end of EU fuel prices due to high
  excise duty and VAT. Prices track closely with Latvia and Estonia.

  Grades tracked:
    Euro 95 (E10) — standard petrol → 'regular'
    Euro 98 (E5)  — premium; est. as regular + EUR 0.10 → 'premium'
    Auto Diesel (EN 590) → 'diesel'

Key price events:
  2026-04-13: Diesel reached €2.151/L (Hormuz crisis; near all-time high)
  2026-04-06: Diesel €2.178/L (Hormuz peak — highest diesel week in 2026)
  2026-05-25: Euro 95 €1.824/L; diesel €1.926/L

Currency: EUR per litre (EC Oil Bulletin — Lithuania national average).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Lithuania (CC BY 4.0) — 52-week history confirmed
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
    ('2026-05-25', 1.824, 1.924, 1.926),
    ('2026-05-18', 1.808, 1.908, 1.932),
    ('2026-05-11', 1.800, 1.900, 1.962),
    ('2026-05-04', 1.782, 1.882, 2.001),
    ('2026-04-27', 1.731, 1.831, 1.990),
    ('2026-04-20', 1.705, 1.805, 2.041),
    ('2026-04-13', 1.745, 1.845, 2.151),
    ('2026-04-06', 1.755, 1.855, 2.178),
    ('2026-03-30', 1.739, 1.839, 2.125),
    ('2026-03-23', 1.725, 1.825, 2.101),
    ('2026-03-16', 1.635, 1.735, 1.952),
    ('2026-03-09', 1.576, 1.676, 1.901),
    ('2026-03-02', 1.471, 1.571, 1.641),
    ('2026-02-23', 1.458, 1.558, 1.615),
    ('2026-02-16', 1.440, 1.540, 1.597),
    ('2026-02-09', 1.450, 1.550, 1.613),
    ('2026-02-02', 1.436, 1.536, 1.597),
    ('2026-01-26', 1.430, 1.530, 1.584),
    ('2026-01-19', 1.422, 1.522, 1.553),
    ('2026-01-12', 1.411, 1.511, 1.537),
    ('2026-01-05', 1.416, 1.516, 1.531),
    ('2025-12-29', 1.397, 1.497, 1.519),
    ('2025-12-22', 1.375, 1.475, 1.497),
    ('2025-12-15', 1.389, 1.489, 1.515),
    ('2025-12-08', 1.417, 1.517, 1.554),
    ('2025-12-01', 1.421, 1.521, 1.572),
    ('2025-11-24', 1.432, 1.532, 1.578),
    ('2025-11-17', 1.422, 1.522, 1.525),
    ('2025-11-10', 1.410, 1.510, 1.505),
    ('2025-11-03', 1.407, 1.507, 1.487),
    ('2025-10-27', 1.408, 1.508, 1.463),
    ('2025-10-20', 1.408, 1.508, 1.461),
    ('2025-10-13', 1.402, 1.502, 1.465),
    ('2025-10-06', 1.401, 1.501, 1.472),
    ('2025-09-29', 1.406, 1.506, 1.482),
    ('2025-09-22', 1.400, 1.500, 1.474),
    ('2025-09-15', 1.392, 1.492, 1.471),
    ('2025-09-08', 1.388, 1.488, 1.472),
    ('2025-09-01', 1.382, 1.482, 1.469),
    ('2025-08-25', 1.391, 1.491, 1.473),
    ('2025-08-18', 1.393, 1.493, 1.482),
    ('2025-08-11', 1.395, 1.495, 1.491),
    ('2025-08-04', 1.396, 1.496, 1.492),
    ('2025-07-28', 1.390, 1.490, 1.498),
    ('2025-07-21', 1.397, 1.497, 1.497),
    ('2025-07-14', 1.392, 1.492, 1.492),
    ('2025-07-07', 1.403, 1.503, 1.488),
    ('2025-06-30', 1.427, 1.527, 1.514),
    ('2025-06-23', 1.419, 1.519, 1.509),
    ('2025-06-16', 1.401, 1.501, 1.423),
    ('2025-06-09', 1.394, 1.494, 1.414),
    ('2025-06-02', 1.396, 1.496, 1.418),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.490, 1.590, 1.570),  # est — Q1 2025
    ('2024-07-01', 1.510, 1.610, 1.520),  # est
    ('2024-01-08', 1.580, 1.680, 1.590),  # est
    ('2023-07-03', 1.600, 1.700, 1.600),  # est
    ('2023-01-02', 1.660, 1.760, 1.680),  # est
    ('2022-07-04', 1.850, 1.950, 1.870),  # est — Ukraine war peak
    ('2022-01-03', 1.380, 1.480, 1.360),  # est
    ('2021-01-04', 1.070, 1.170, 1.030),  # est — COVID recovery
    ('2020-05-04', 0.840, 0.940, 0.800),  # est — COVID low
    ('2019-01-07', 1.120, 1.220, 1.090),  # est
    ('2018-10-01', 1.330, 1.430, 1.290),  # est — oil spike
    ('2018-01-08', 1.070, 1.170, 1.030),  # est
    ('2017-01-09', 1.000, 1.100, 0.970),  # est
    ('2016-01-04', 0.900, 1.000, 0.870),  # est
]

YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('lithuania')
        print("Found existing Lithuania sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Lithuania sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='lithuania', rows=120, cols=6)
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
    print(f'\n✅ Lithuania sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(ROWS) - confirmed} rows estimated.')
    print('Prices: EUR/litre (EC Oil Bulletin — Lithuania national average).')
    print('NOTE: premium (Euro 98) estimated as regular + EUR 0.10 throughout.')
    print('NOTE: Diesel Hormuz peak €2.178 (Apr 6, 2026); petrol peak €1.824 (May 25, 2026).')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Lithuania')

if __name__ == '__main__':
    main()
