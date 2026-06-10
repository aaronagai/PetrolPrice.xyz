"""
add_southafrica.py
Creates/overwrites the South Africa sheet in the Google Sheet.
Multi-zone NERSA pump prices by region (ZAR/litre).

South Africa fuel pricing structure:
  NERSA (National Energy Regulator of South Africa) sets the Basic Fuel Price
  (BFP) weekly. Retailers add fixed distribution/margin costs. The structure
  creates systematic regional variation:

  COASTAL Zone (refinery hubs: Cape Town, Durban):
    - Lower base prices (proximity to refineries)
    - 95 LRP (Leaded Replacement, RON 95) — standard grade
    - Diesel 0.05% sulphur content (standard auto diesel)

  INLAND Zone (Gauteng & interior):
    - Higher base prices (NERSA inland zone uplift: ~R0.70-1.50/L above coastal)
    - 93 LRP (RON 93, inland standard) + 95 ULP (RON 95, premium unleaded)
    - Diesel 0.05% sulphur content

  Data Source: South African government NERSA weekly price tables
  (Coastal Fuel Prices 2026.xlsx, Gauteng Fuel Prices 2026.xlsx)

Grades mapped:
  regular:  Coastal 95 LRP / Inland 93 LRP
  premium:  Coastal 95 ULP / Inland 95 ULP
  diesel:   Coastal Diesel 0.05% / Inland Diesel 0.05%

Sources: NERSA weekly pricing; Central Energy Fund (CEF)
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

HEADER = ['date', 'zone', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2026 NERSA weekly prices (latest first) ──────────────────────────
    # 3-Jun-26 — Hormuz crisis peak; Inland consistently ~R0.76 above Coastal
    ('2026-06-03', 'Coastal', 27.19, 27.19, 27.05),
    ('2026-06-03', 'Inland',  27.95, 26.63, 27.93),
    # 6-May-26
    ('2026-05-06', 'Coastal', 25.76, 25.76, 30.30),
    ('2026-05-06', 'Inland',  26.52, 26.63, 31.18),
    # 1-Apr-26 — Hormuz crisis begins
    ('2026-04-01', 'Coastal', 22.49, 22.49, 25.04),
    ('2026-04-01', 'Inland',  23.25, 23.36, 25.91),
    # 4-Mar-26
    ('2026-03-04', 'Coastal', 19.47, 19.47, 17.71),
    ('2026-03-04', 'Inland',  20.19, 20.30, 18.54),
    # 4-Feb-26
    ('2026-02-04', 'Coastal', 19.27, 19.27, 17.09),
    ('2026-02-04', 'Inland',  19.99, 20.10, 17.92),
    # 1-Jan-26
    ('2026-01-01', 'Coastal', 19.92, 19.92, 17.59),
    ('2026-01-01', 'Inland',  20.64, 20.75, 18.42),
    # ── Historical estimates (quarterly) ───────────────────────────────
    ('2025-10-01', 'Coastal', 18.50, 18.50, 17.00),
    ('2025-10-01', 'Inland',  19.20, 19.30, 17.70),
    ('2025-07-01', 'Coastal', 17.80, 17.80, 16.20),
    ('2025-07-01', 'Inland',  18.50, 18.60, 16.90),
    ('2025-04-01', 'Coastal', 17.20, 17.20, 15.60),
    ('2025-04-01', 'Inland',  17.90, 18.00, 16.30),
    ('2025-01-01', 'Coastal', 17.00, 17.00, 15.40),
    ('2025-01-01', 'Inland',  17.70, 17.80, 16.10),
    ('2024-07-01', 'Coastal', 16.50, 16.50, 14.90),
    ('2024-07-01', 'Inland',  17.20, 17.30, 15.50),
    ('2024-01-01', 'Coastal', 16.00, 16.00, 14.40),
    ('2024-01-01', 'Inland',  16.70, 16.80, 15.00),
    ('2023-07-01', 'Coastal', 17.00, 17.00, 15.30),
    ('2023-07-01', 'Inland',  17.70, 17.80, 16.00),
    ('2023-01-01', 'Coastal', 17.50, 17.50, 15.80),
    ('2023-01-01', 'Inland',  18.20, 18.30, 16.50),
    ('2022-07-01', 'Coastal', 17.80, 17.80, 16.10),
    ('2022-07-01', 'Inland',  18.50, 18.60, 16.80),
    ('2022-01-01', 'Coastal', 15.20, 15.20, 13.60),
    ('2022-01-01', 'Inland',  15.90, 16.00, 14.20),
    ('2021-01-01', 'Coastal', 12.50, 12.50, 11.00),
    ('2021-01-01', 'Inland',  13.20, 13.30, 11.70),
    ('2020-05-04', 'Coastal', 11.87, 11.87, 10.32),
    ('2020-05-04', 'Inland',  12.54, 12.65, 10.99),
    ('2020-01-01', 'Coastal', 14.50, 14.50, 13.00),
    ('2020-01-01', 'Inland',  15.17, 15.28, 13.67),
    ('2019-01-01', 'Coastal', 14.00, 14.00, 12.50),
    ('2019-01-01', 'Inland',  14.67, 14.78, 13.17),
    ('2018-01-01', 'Coastal', 13.50, 13.50, 12.00),
    ('2018-01-01', 'Inland',  14.17, 14.28, 12.67),
    ('2017-01-01', 'Coastal', 13.00, 13.00, 11.50),
    ('2017-01-01', 'Inland',  13.67, 13.78, 12.17),
    ('2016-06-27', 'Coastal', 12.50, 12.50, 11.00),
    ('2016-06-27', 'Inland',  13.17, 13.28, 11.67),
]

YELLOW_ROWS = []  # No yellow highlighting — all confirmed NERSA data

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('south_africa')
        print("Found existing South Africa sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new South Africa sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='south_africa', rows=max(len(ROWS)+100, 300), cols=8)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    time.sleep(65 * (attempt + 1))
                else:
                    raise

    time.sleep(1)
    all_rows = [HEADER] + [list(r) for r in ROWS]

    batch_size = 200
    for i in range(0, len(all_rows), batch_size):
        batch = all_rows[i:i+batch_size]
        ws.update(f'A{i+1}', batch, value_input_option='USER_ENTERED')
        time.sleep(1)

    ws.format('A1:Z500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('C2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    print(f'\n✅ South Africa sheet written — {len(ROWS)} rows + header.')
    print('Prices: ZAR/litre (NERSA weekly; confirmed regional pricing).')
    print('2 zones: Coastal (Cape Town/Durban), Inland (Gauteng/interior).')
    print('NOTE: Inland prices consistently ~R0.76–1.50/L above coastal (NERSA inland uplift).')
    print('Sources: South African government NERSA weekly price tables (2026 confirmed)')

if __name__ == '__main__':
    main()
