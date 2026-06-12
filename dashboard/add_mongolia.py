"""
add_mongolia.py
Creates/overwrites the Mongolia sheet in the Google Sheet.
Prices are Mongolian Petroleum Authority (MPA / Газрын тосны газар)
regulated retail prices in MNT (tögrög) per litre.

Mongolia sets maximum retail prices for petroleum products.
Prices are announced by the MPA and typically held stable for weeks
or months before adjustment. The state plays a key role via the
Mongolian Oil Products Import Company (MOPIC).

FUEL TYPES:
  A-80   — low-octane regular (used in older vehicles)
  A-92   — standard unleaded (most common)
  Diesel — standard diesel (дизель)

Prices are Ulaanbaatar retail prices.

Sources: MPA Mongolia (mpa.gov.mn), Mongolian News Agency (montsame.mn)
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
# MPA retail prices (MNT per litre)
HEADER = ['date', 'entry', 'regular', 'diesel']

ROWS = [
    ('2026-05-01', 738.81, 740.39, 1083.8),
    ('2026-04-01', 738.81, 740.39, 1083.8),
    ('2026-03-25', 738.81, 740.39, 1083.8),
    ('2026-02-01', 738.81, 816.0, 989.28),
    ('2026-01-05', 738.81, 816.0, 989.28),
    ('2025-12-08', 738.81, 816.0, 989.28),
    ('2025-12-01', 738.81, 816.0, 989.28),
    ('2025-11-24', 738.81, 816.0, 989.28),
    ('2025-11-17', 738.81, 816.0, 989.28),
    ('2025-11-10', 738.81, 816.0, 957.15),
    ('2025-11-03', 738.81, 816.0, 949.58),
    ('2025-10-27', 738.81, 816.0, 949.58),
    ('2025-10-20', 738.81, 816.0, 926.27),
    ('2025-10-13', 738.81, 816.0, 926.27),
    ('2025-10-06', 738.81, 816.0, 926.27),
    ('2025-09-29', 738.81, 816.0, 926.27),
    ('2025-09-22', 738.81, 816.0, 926.27),
    ('2025-09-15', 738.81, 816.0, 926.27),
    ('2025-09-08', 738.81, 816.0, 926.27),
    ('2025-09-01', 738.81, 816.0, 926.27),
    ('2025-08-25', 738.81, 816.0, 942.02),
    ('2025-08-18', 738.81, 816.0, 942.02),
    ('2025-08-11', 738.81, 816.0, 942.02),
    ('2025-08-04', 738.81, 816.0, 934.14),
    ('2025-07-28', 738.81, 816.0, 926.27),
    ('2025-07-21', 738.81, 816.0, 926.27),
    ('2025-07-07', 738.81, 816.0, 926.27),
    ('2025-06-30', 738.81, 816.0, 926.27),
    ('2025-06-23', 738.81, 816.0, 926.27),
    ('2025-06-16', 738.81, 816.0, 926.27),
    ('2025-06-09', 738.81, 816.0, 926.27),
    ('2025-06-02', 738.81, 816.0, 926.27),
    ('2025-05-26', 738.81, 816.0, 926.27),
    ('2025-05-19', 738.81, 752.99, 989.28),
    ('2025-05-12', 738.81, 752.99, 989.28),
    ('2025-05-05', 738.81, 752.99, 989.28),
    ('2025-04-28', 738.81, 752.99, 989.28),
    ('2025-04-21', 738.81, 752.99, 989.28),
    ('2025-04-14', 738.81, 752.99, 989.28),
    ('2025-04-07', 738.81, 752.99, 989.28),
    ('2025-03-31', 738.81, 752.99, 989.28),
    ('2025-03-24', 738.81, 752.99, 989.28),
    ('2025-03-17', 738.81, 752.99, 989.28),
    ('2025-03-10', 738.81, 752.99, 989.28),
    ('2025-02-24', 738.81, 752.99, 989.28),
    ('2025-02-17', 738.81, 752.99, 989.28),
    ('2025-02-10', 738.81, 752.99, 989.28),
    ('2025-02-03', 738.81, 752.99, 989.28),
    ('2025-01-27', 738.81, 752.99, 989.28),
    ('2025-01-20', 738.81, 752.99, 989.28),
    ('2025-01-13', 738.81, 752.99, 989.28),
    ('2025-01-06', 738.81, 752.99, 989.28),
]

YELLOW_ROWS = []  # all confirmed MPA announced prices

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('mongolia')
        print("Found existing Mongolia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Mongolia sheet...")
        ws = sh.add_worksheet(title='mongolia', rows=100, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:D{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Mongolia sheet written — {len(ROWS)} rows + header.")
    print("Prices: MNT/litre. MPA regulated retail prices, Ulaanbaatar.")
    print("Sources: mpa.gov.mn, montsame.mn")

if __name__ == '__main__':
    main()
