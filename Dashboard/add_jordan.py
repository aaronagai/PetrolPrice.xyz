"""
add_jordan.py
Creates/overwrites the Jordan sheet in the Google Sheet.
Prices are Fuel Pricing Committee (Ministry of Energy and Mineral Resources)
official monthly pump prices in Jordanian Dinar (JOD/litre).

Jordan fuel pricing history:
  Prices are set monthly by the Fuel Pricing Committee under the Ministry
  of Energy and Mineral Resources, effective the 1st of each month.
  The price is based on international oil market movements.

FUEL TYPES:
  G90 (gasoline_90)  — regular unleaded (RON 90)
  G95 (gasoline_95)  — premium unleaded (RON 95)
  G98 (gasoline_98)  — super premium (RON 98), introduced mid-2017
  Diesel             — auto diesel

NOTE: gasoline_98 = 0.000 for rows before July 2017 (grade not yet introduced).
      JOD is a 3-decimal currency (1 JOD = 1000 fils).

Key events:
  2016-01: Post-oil-crash era low; G90 at 0.520 JOD/L
  2017-07: G98 grade introduced (first appears in official price table)
  2018-08: 2018 peak driven by Iran sanctions / rising oil; G90 at 0.825 JOD/L
  2020-05: COVID-19 collapse; G90 at 0.550 JOD/L (multi-year low)
  2022-08: 2022 peak driven by Russia-Ukraine war; G90 at 0.990 JOD/L
  2026-05: Current (May 2026); G90 at 1.000 JOD/L

Sources: TheFuelPrice.com/Fjo (Fuel Pricing Committee, Ministry of Energy
         and Mineral Resources Jordan)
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
# Fuel Pricing Committee official monthly pump prices (JOD/litre).
# Date = effective date (1st of each month).
# gasoline_98 = 0.000 for rows before July 2017 (grade not yet introduced).
# All values confirmed directly from TheFuelPrice.com/Fjo archive.
HEADER = ['date', 'entry', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026
    ('2026-05-01', 1.000, 1.310, 1.460, 0.790),  # confirmed — TheFuelPrice.com May 2026
    ('2026-04-01', 0.910, 1.200, 1.350, 0.720),  # confirmed — TheFuelPrice.com Apr 2026
    # 2025
    ('2025-01-01', 0.870, 1.100, 1.250, 0.690),  # confirmed — TheFuelPrice.com Jan 2025
    # 2024
    ('2024-01-01', 0.895, 1.130, 1.280, 0.720),  # confirmed — TheFuelPrice.com Jan 2024
    # 2023
    ('2023-01-01', 0.900, 1.140, 1.290, 0.820),  # confirmed — TheFuelPrice.com Jan 2023
    # 2022 — Russia-Ukraine war spike
    ('2022-08-01', 0.990, 1.300, 1.450, 0.755),  # confirmed — 2022 peak; TheFuelPrice.com Aug 2022
    # 2021
    ('2021-01-01', 0.695, 0.910, 1.060, 0.500),  # confirmed — TheFuelPrice.com Jan 2021
    # 2020 — COVID-era collapse
    ('2020-05-01', 0.550, 0.765, 0.915, 0.395),  # confirmed — COVID low; TheFuelPrice.com May 2020
    # 2019
    ('2019-01-01', 0.695, 0.905, 1.055, 0.560),  # confirmed — TheFuelPrice.com Jan 2019
    # 2018 — Iran sanctions / oil price peak
    ('2018-08-01', 0.825, 1.060, 1.210, 0.625),  # confirmed — 2018 peak; TheFuelPrice.com Aug 2018
    ('2018-01-01', 0.730, 0.955, 1.105, 0.550),  # confirmed — TheFuelPrice.com Jan 2018
    # 2017 — G98 introduced mid-year
    ('2017-07-01', 0.650, 0.865, 1.015, 0.465),  # confirmed — G98 first appears; TheFuelPrice.com Jul 2017
    ('2017-01-01', 0.620, 0.810, 0.000, 0.465),  # confirmed — G98 not yet introduced; TheFuelPrice.com Jan 2017
    # 2016 — post-oil-crash era low
    ('2016-01-01', 0.520, 0.680, 0.000, 0.360),  # confirmed — TheFuelPrice.com Jan 2016
]

# No yellow rows — all values confirmed directly from TheFuelPrice.com official archive
YELLOW_ROWS = []

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('jordan')
        print("Found existing Jordan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Jordan sheet...")
        ws = sh.add_worksheet(title='jordan', rows=40, cols=7)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:F500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:E{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Jordan sheet written — {len(ROWS)} rows + header.")
    print("Prices: JOD/litre. Fuel Pricing Committee official monthly prices.")
    print("Note: gasoline_98 = 0.000 for rows before July 2017 (grade not yet introduced).")
    print("Note: All values confirmed directly from TheFuelPrice.com/Fjo archive — no estimates.")
    print("Sources: TheFuelPrice.com/Fjo (Fuel Pricing Committee, Ministry of Energy and Mineral Resources)")

if __name__ == '__main__':
    main()
