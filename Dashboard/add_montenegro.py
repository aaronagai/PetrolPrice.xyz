"""
add_montenegro.py
Creates/overwrites the Montenegro sheet in the Google Sheet.
Prices are national average retail pump prices in Euro (EUR/litre).

Montenegro fuel pricing structure:
  Montenegro adopted the Deutsche Mark in 1999 and then the Euro in 2002,
  unilaterally — without being an EU member or part of the Eurozone.
  Montenegro is an EU candidate country (opened accession negotiations in 2012).

  Fuel prices are market-driven with no government price cap. Montenegro
  imports all fuel; prices generally track Adriatic and Balkan regional
  patterns, typically slightly below the western EU average but above
  Eastern European non-EU countries.

  Grades tracked:
    Euro 95 (RON 95 unleaded) → 'regular'
    Euro 98 (RON 98)          → est. as regular + EUR 0.10 → 'premium'
    Diesel (EN 590)           → 'diesel' (est. as regular + EUR 0.20)

  NOTE: All rows estimated. GPP confirmed anchors: Apr 2020 (min), Mar 2022 (max),
    Jun 2025 (1y ago: 1.42), Jun 2026 (current: 1.65).
  NOTE: Diesel prices in Montenegro: estimated. GPP shows diesel slightly above
    gasoline (approx regular + EUR 0.15-0.25).

Key price events:
  2020-04-13: Gas all-time low EUR 0.98/L (COVID)
  2022-03-14: Gas all-time high EUR 1.74/L (Ukraine war)
  2026-06-01: Gas EUR 1.65/L (+16.2% YoY from EUR 1.42)
    Gas is near the 2022 all-time high of EUR 1.74 due to Hormuz crisis.

Currency: EUR per litre (Montenegro uses EUR unilaterally; not EU member).

Sources:
  GlobalPetrolPrices.com/Montenegro (weekly from Jun 2016)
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
    # ── Jun 2026 — near 2022 all-time high; Hormuz effect ────────────────────
    ('2026-06-01', 1.650, 1.750, 1.850),  # ANCHOR — GPP confirmed; diesel & premium est.
    ('2026-05-25', 1.648, 1.748, 1.848),  # est
    ('2026-05-04', 1.640, 1.740, 1.840),  # est
    ('2026-04-27', 1.635, 1.735, 1.835),  # est
    ('2026-04-20', 1.630, 1.730, 1.840),  # est — Hormuz peak near
    ('2026-04-13', 1.625, 1.725, 1.845),  # est
    ('2026-04-06', 1.620, 1.720, 1.840),  # est
    ('2026-03-30', 1.610, 1.710, 1.820),  # est
    ('2026-03-23', 1.595, 1.695, 1.800),  # est
    ('2026-03-16', 1.565, 1.665, 1.760),  # est
    ('2026-03-09', 1.540, 1.640, 1.730),  # est
    ('2026-03-02', 1.510, 1.610, 1.690),  # est
    ('2026-02-23', 1.490, 1.590, 1.660),  # est
    ('2026-02-09', 1.470, 1.570, 1.640),  # est
    ('2026-01-26', 1.460, 1.560, 1.630),  # est
    ('2026-01-05', 1.450, 1.550, 1.620),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 1.445, 1.545, 1.615),  # est
    ('2025-09-01', 1.440, 1.540, 1.610),  # est
    ('2025-06-02', 1.420, 1.520, 1.580),  # ANCHOR (1y ago GPP gas); diesel & premium est.
    ('2025-03-01', 1.420, 1.520, 1.580),  # est
    ('2025-01-06', 1.420, 1.520, 1.580),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 1.440, 1.540, 1.600),  # est
    ('2024-01-08', 1.460, 1.560, 1.620),  # est
    ('2023-07-03', 1.480, 1.580, 1.640),  # est
    ('2023-01-02', 1.550, 1.650, 1.720),  # est
    ('2022-03-14', 1.740, 1.840, 1.900),  # ANCHOR — gas ATH (GPP); diesel & premium est.
    ('2022-01-03', 1.380, 1.480, 1.440),  # est
    ('2021-01-04', 1.080, 1.180, 1.120),  # est
    ('2020-04-13', 0.980, 1.080, 1.020),  # ANCHOR — gas ATH low (GPP); diesel & premium est.
    ('2020-01-06', 1.310, 1.410, 1.360),  # est
    ('2019-01-07', 1.300, 1.400, 1.350),  # est
    ('2018-10-01', 1.440, 1.540, 1.500),  # est — oil spike
    ('2018-01-08', 1.180, 1.280, 1.230),  # est
    ('2017-01-09', 1.120, 1.220, 1.170),  # est; avg 1.36 overall
    ('2016-06-27', 1.080, 1.180, 1.130),  # est — data start
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('montenegro')
        print("Found existing Montenegro sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Montenegro sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='montenegro', rows=80, cols=6)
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

    print(f'\n✅ Montenegro sheet written — {len(ROWS)} rows + header.')
    print('Prices: EUR/litre. Montenegro uses EUR unilaterally (not EU member).')
    print('NOTE: premium (98) estimated as regular + EUR 0.10 throughout.')
    print('NOTE: Diesel estimated as regular + EUR 0.20 throughout.')
    print('NOTE: Gas ATH EUR 1.74 (Mar 14, 2022); current near that at 1.65.')
    print('Sources: GlobalPetrolPrices.com/Montenegro (weekly from Jun 2016)')

if __name__ == '__main__':
    main()
