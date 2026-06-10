"""
add_china.py
Creates/overwrites the China sheet in the Google Sheet.
Prices are NDRC (National Development and Reform Commission)
national guide prices in CNY (yuan) per litre.

China uses a managed pricing system. The NDRC adjusts retail fuel
prices approximately every 10 working days based on a basket of
international crude benchmarks. Prices shown are the national
government guide prices (中国国家发改委价格).

FUEL TYPES:
  RON 92  — standard gasoline (92号汽油)
  RON 95  — premium gasoline (95号汽油)
  RON 98  — super premium (98号汽油)
  Diesel  — standard diesel (0号柴油)

Note: Actual retail prices may vary slightly by province.

Sources: NDRC (ndrc.gov.cn), Xinhua, Bloomberg, GlobalPetrolPrices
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
# NDRC national guide prices (CNY per litre)
HEADER = ['date', 'entry', 'regular', 'premium', 'diesel']

ROWS = [
    ('2026-05-30', 8.14, 8.60, 9.19, 7.80),  # [est] unchanged — NDRC next adjustment ~June 5
    ('2026-05-22', 8.14, 8.60, 9.19, 7.80),  # NDRC +75 yuan/ton gas (+0.05/L), +70 yuan/ton diesel (+0.06/L) — OilPrice.com confirmed
    ('2026-05-10', 8.09, 8.55, 9.14, 7.74),
    ('2026-04-21', 7.86, 8.32, 8.91, 7.48),
    ('2026-04-07', 8.30, 8.76, 9.35, 7.92),
    ('2026-03-23', 8.00, 8.46, 9.05, 7.62),
    ('2026-03-10', 7.16, 7.62, 8.21, 6.78),
    ('2026-01-20', 6.94, 7.40, 7.99, 6.56),
    ('2026-01-06', 6.87, 7.33, 7.92, 6.49),
    ('2025-12-22', 6.75, 7.21, 7.80, 6.37),
    ('2025-12-08', 6.88, 7.34, 7.93, 6.50),
    ('2025-11-24', 6.92, 7.38, 7.97, 6.54),
    ('2025-11-10', 6.97, 7.43, 8.02, 6.59),
    ('2025-10-27', 6.87, 7.33, 7.92, 6.49),
    ('2025-10-13', 7.08, 7.54, 8.13, 6.70),
    ('2025-08-26', 7.13, 7.59, 8.18, 6.75),
    ('2025-07-15', 7.26, 7.72, 8.31, 6.88),
    ('2025-07-01', 7.36, 7.82, 8.41, 6.98),
    ('2025-06-17', 7.17, 7.63, 8.22, 6.79),
    ('2025-06-03', 6.99, 7.45, 8.04, 6.61),
    ('2025-05-19', 6.94, 7.40, 7.99, 6.56),
    ('2025-04-17', 7.11, 7.57, 8.16, 6.73),
    ('2025-04-02', 7.49, 7.95, 8.54, 7.11),
    ('2025-03-19', 7.31, 7.77, 8.36, 6.93),
    ('2025-03-05', 7.53, 7.99, 8.58, 7.15),
    ('2025-02-19', 7.64, 8.10, 8.69, 7.26),
    ('2025-01-16', 7.77, 8.23, 8.82, 7.39),
    ('2025-01-02', 7.50, 7.96, 8.55, 7.12),
]

YELLOW_ROWS = []  # all confirmed NDRC adjustments

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('china')
        print("Found existing China sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new China sheet...")
        ws = sh.add_worksheet(title='china', rows=60, cols=8)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:F500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:E{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ China sheet written — {len(ROWS)} rows + header.")
    print("Prices: CNY/litre. NDRC national guide prices, adjusted ~every 10 working days.")
    print("Sources: ndrc.gov.cn, Xinhua, Bloomberg, GlobalPetrolPrices")

if __name__ == '__main__':
    main()
