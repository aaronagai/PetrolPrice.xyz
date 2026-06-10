"""
add_oman.py
Creates/overwrites the Oman sheet in the Google Sheet.
Prices are Ministry of Oil & Gas official monthly pump prices
in Omani Rial (OMR/litre).

Oman fuel pricing history:
  Until Jan 14, 2016: subsidised fixed prices.
  Jan 15, 2016: Full fuel price deregulation. Prices set monthly
    by the Ministry of Oil & Gas, aligned to international markets.
    M95 (regular unleaded)  → 0.160 OMR/L
    Diesel                  → 0.160 OMR/L
    (M90 still in use; M91 not yet introduced)
  Nov 2016: M90 discontinued; replaced by M91 (RON 91).
  Jan 17, 2018: 98 ULTiMAX grade introduced by OOMCO/Shell.
    98 ULTiMAX → 0.266 OMR/L (premium grade)
  Jan 2022 onward: M91/M95/Diesel prices frozen by government policy
    at 0.229 / 0.239 / 0.258 OMR/L through at least May 2026.
    98 ULTiMAX continues to fluctuate.

FUEL TYPES:
  M91 (gasoline_m91)     — regular unleaded (RON 91), introduced Nov 2016
  M95 (gasoline_m95)     — premium unleaded (RON 95)
  98 ULTiMAX (ultimax_98) — super premium (RON 98), introduced Jan 17, 2018
                            by OOMCO/Shell
  Diesel                  — auto diesel

NOTE: gasoline_m91 = 0.000 for rows before Nov 2016 (M91 not yet introduced;
      M90 was used but replaced by M91).
      ultimax_98 = 0.000 for rows before Jan 17, 2018 (grade not yet available).
      Rows for 2023–2025: M91/M95/Diesel confirmed frozen at Jan 2022 levels;
      98 ULTiMAX values are estimated by linear interpolation (marked yellow).
      Jul 2018: 98 ULTiMAX available but price not in source data; estimated
      by interpolation between Jan 2018 launch and Jan 2019 (marked yellow).

Sources: OOMCO (oomco.com), TheFuelPrice.com/Foman (Jan 2016 – Nov 2022),
         Ministry of Oil & Gas Oman, GlobalPetrolPrices.com/Oman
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
# Ministry of Oil & Gas official monthly pump prices (OMR/litre).
# Date = effective date (1st of each month, or actual date for mid-month events).
# gasoline_m91 = 0.000 before Nov 2016 (M91 not yet introduced).
# ultimax_98   = 0.000 before Jan 17, 2018 (grade not yet available).
HEADER = ['date', 'entry', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026 — M91/M95/Diesel frozen since Jan 2022; 98 ULTiMAX confirmed by OOMCO
    ('2026-05-01', 0.229, 0.239, 0.399, 0.258),  # confirmed — OOMCO website May 2026
    # 2025 — M91/M95/Diesel confirmed frozen; 98 ULTiMAX estimated
    ('2025-01-01', 0.229, 0.239, 0.414, 0.258),  # M91/M95/D frozen confirmed; 98 estimated (interpolated)
    # 2024 — M91/M95/Diesel confirmed frozen; 98 ULTiMAX estimated
    ('2024-01-01', 0.229, 0.239, 0.426, 0.258),  # M91/M95/D frozen confirmed; 98 estimated (interpolated)
    # 2023 — M91/M95/Diesel confirmed frozen; 98 ULTiMAX estimated
    ('2023-01-01', 0.229, 0.239, 0.437, 0.258),  # M91/M95/D frozen confirmed; 98 estimated (interpolated)
    # 2022
    ('2022-11-01', 0.229, 0.239, 0.439, 0.258),  # confirmed — TheFuelPrice.com (last available data)
    ('2022-01-01', 0.229, 0.239, 0.340, 0.258),  # confirmed — TheFuelPrice.com; M91/M95/D freeze begins
    # 2021
    ('2021-07-01', 0.227, 0.237, 0.322, 0.247),  # confirmed — TheFuelPrice.com
    ('2021-01-01', 0.180, 0.194, 0.260, 0.209),  # confirmed — TheFuelPrice.com
    # 2020
    ('2020-04-01', 0.180, 0.192, 0.260, 0.217),  # confirmed — TheFuelPrice.com; COVID-era low
    # 2019
    ('2019-07-01', 0.205, 0.215, 0.245, 0.245),  # confirmed — TheFuelPrice.com
    ('2019-01-01', 0.198, 0.209, 0.248, 0.238),  # confirmed — TheFuelPrice.com
    # 2018
    ('2018-07-01', 0.214, 0.225, 0.257, 0.245),  # M91/M95/D confirmed; 98 estimated (grade active but not in source)
    ('2018-01-17', 0.199, 0.213, 0.266, 0.230),  # confirmed — 98 ULTiMAX launch date (OOMCO/Shell)
    ('2018-01-01', 0.199, 0.213, 0.000, 0.230),  # confirmed — 98 not yet available pre-Jan 17
    # 2017
    ('2017-07-01', 0.175, 0.183, 0.000, 0.192),  # confirmed — TheFuelPrice.com
    ('2017-01-01', 0.176, 0.186, 0.000, 0.195),  # confirmed — TheFuelPrice.com; M91 active since Nov 2016
    # 2016
    ('2016-07-01', 0.000, 0.180, 0.000, 0.188),  # confirmed — TheFuelPrice.com; M91 not yet introduced
    ('2016-01-15', 0.000, 0.160, 0.000, 0.160),  # confirmed — deregulation effective date; M91 not yet
]

# Yellow rows (0-based index in ROWS) — estimated/interpolated values
YELLOW_ROWS = [1, 2, 3, 11]
# 1 = Jan 2025 (98 ULTiMAX interpolated; no source data for 2023-2025)
# 2 = Jan 2024 (98 ULTiMAX interpolated)
# 3 = Jan 2023 (98 ULTiMAX interpolated)
# 11 = Jul 2018 (98 ULTiMAX active but price not in TheFuelPrice.com data; interpolated)

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('oman')
        print("Found existing Oman sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Oman sheet...")
        ws = sh.add_worksheet(title='oman', rows=40, cols=7)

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

    print(f"\n✅ Oman sheet written — {len(ROWS)} rows + header.")
    print("Prices: OMR/litre. Ministry of Oil & Gas official monthly pump prices.")
    print("Note: gasoline_m91 = 0.000 for rows before Nov 2016 (M91 not yet introduced).")
    print("Note: ultimax_98 = 0.000 for rows before Jan 17, 2018 (grade not yet available).")
    print("Note: M91/M95/Diesel frozen at 0.229/0.239/0.258 OMR from Jan 2022 onward.")
    print("Note: 98 ULTiMAX values for 2023–2025 and Jul 2018 are estimated (yellow rows).")
    print("Sources: OOMCO, TheFuelPrice.com, Ministry of Oil & Gas Oman")

if __name__ == '__main__':
    main()
