"""
add_uae.py
Creates/overwrites the UAE sheet in the Google Sheet.
Prices are UAE Fuel Price Committee monthly pump prices in
UAE Dirham (AED/litre), effective the 1st of each month.

UAE fuel prices are set monthly by the UAE Fuel Price Committee
(under the Ministry of Energy & Infrastructure). Prices are
announced on the last day of each month and take effect on the
1st. All Emirates (Dubai, Abu Dhabi, Sharjah, Ajman, etc.) share
the same pump price.

FUEL TYPES:
  E-Plus 91  — economy unleaded (RON 91, cheapest grade)
  Special 95 — standard unleaded (RON 95, most common)
  Super 98   — premium unleaded (RON 98)
  Diesel     — auto diesel

Sources: UAE Fuel Price Committee (Ministry of Energy & Infrastructure),
         Gulf News, Khaleej Times, IPT Energy (ipt-energy.com/uae/fuel-prices)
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
# UAE Fuel Price Committee monthly pump prices (AED per litre)
# All prices effective from the 1st of the stated month.
HEADER = ['date', 'entry', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026
    ('2026-06-01', 3.76, 3.83, 3.95, 4.33),  # confirmed — UAE Fuel Price Committee Jun-1 (Gulf News); diesel -0.36
    ('2026-05-01', 3.48, 3.55, 3.66, 4.69),
    ('2026-04-01', 3.20, 3.28, 3.39, 4.69),
    ('2026-03-01', 2.40, 2.48, 2.59, 2.72),
    ('2026-02-01', 2.26, 2.33, 2.45, 2.52),
    ('2026-01-01', 2.34, 2.42, 2.53, 2.55),
    # 2025
    ('2025-12-01', 2.51, 2.58, 2.70, 2.85),
    ('2025-11-01', 2.44, 2.51, 2.63, 2.67),
    ('2025-10-01', 2.58, 2.66, 2.77, 2.71),
    ('2025-09-01', 2.51, 2.58, 2.70, 2.66),
    ('2025-08-01', 2.50, 2.57, 2.69, 2.78),
    ('2025-07-01', 2.51, 2.58, 2.70, 2.63),
    ('2025-06-01', 2.39, 2.47, 2.58, 2.45),
    ('2025-05-01', 2.39, 2.47, 2.58, 2.52),
    ('2025-04-01', 2.38, 2.46, 2.57, 2.63),
    ('2025-03-01', 2.54, 2.61, 2.73, 2.77),
    ('2025-02-01', 2.55, 2.63, 2.74, 2.82),
    ('2025-01-01', 2.43, 2.50, 2.61, 2.68),
]

# Yellow rows (0-based index in ROWS) — estimated values
# Row 11 (Jun 2025): Super 98 estimated from grade differential (E-Plus/Special confirmed)
# Row 8  (Sep 2025): Special 95 estimated from grade differential (E-Plus/Super confirmed)
YELLOW_ROWS = [11, 8]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('uae')
        print("Found existing UAE sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new UAE sheet...")
        ws = sh.add_worksheet(title='uae', rows=60, cols=8)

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

    print(f"\n✅ UAE sheet written — {len(ROWS)} rows + header.")
    print("Prices: AED/litre. UAE Fuel Price Committee monthly retail prices.")
    print("Sources: UAE Ministry of Energy, Gulf News, Khaleej Times, ipt-energy.com/uae/fuel-prices")

if __name__ == '__main__':
    main()
