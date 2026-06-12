"""
add_pakistan.py
Creates/overwrites the Pakistan sheet in the Google Sheet.
Prices are OGRA (Oil and Gas Regulatory Authority) / Finance Division
notified petroleum prices in PKR (Pakistani Rupee) per litre.

Pakistan revises fuel prices fortnightly (1st and 16th of each month).
The Finance Division issues a notification setting the maximum retail
price for petroleum products across Pakistan.

FUEL TYPES:
  Petrol MS       — Motor Spirit (RON 92, main petrol grade)
  High Speed Diesel (HSD) — standard diesel for vehicles

Sources: OGRA (ogra.org.pk), Finance Division, ARY News, Geo News,
         Dawn.com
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
# OGRA / Finance Division notified prices (PKR per litre)
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-06-06', 377.78, 380.78),  # June 6: PREMIER EURO 5 / HI-CETANE DIESEL EURO 5
    ('2026-05-16', 1.47, 1.47),
    ('2026-05-09', 1.49, 1.49),
    ('2026-05-01', 1.44, 1.44),
    ('2026-04-25', 1.41, 1.37),
    ('2026-04-11', 1.32, 1.39),
    ('2026-04-05', 1.36, 1.58),
    ('2026-04-03', 1.65, 1.87),
    ('2026-03-07', 1.15, 1.21),
    ('2026-03-01', 0.96, 1.01),
    ('2026-01-16', 0.91, 0.93),
    ('2025-12-16', 0.95, 1.01),
    ('2025-12-01', 0.95, 1.01),
    ('2025-11-16', 0.95, 1.02),
    ('2025-11-01', 0.95, 1.0),
    ('2025-10-16', 0.95, 0.99),
    ('2025-10-01', 0.97, 0.99),
    ('2025-08-15', 0.95, 0.98),
    ('2025-08-01', 0.95, 1.03),
    ('2025-07-16', 0.98, 1.02),
    ('2025-07-01', 0.96, 0.98),
    ('2025-06-16', 0.93, 0.94),
    ('2025-05-01', 0.93, 0.95),
    ('2025-04-16', 0.92, 0.98),
    ('2025-02-01', 0.92, 0.96),
    ('2025-01-15', 0.92, 0.94),
    ('2025-01-01', 0.91, 0.93),
]

YELLOW_ROWS = []  # all confirmed OGRA / Finance Division notifications

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('pakistan')
        print("Found existing Pakistan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Pakistan sheet...")
        ws = sh.add_worksheet(title='pakistan', rows=60, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:D500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:C{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Pakistan sheet written — {len(ROWS)} rows + header.")
    print("Prices: PKR/litre. OGRA fortnightly notified prices.")
    print("Sources: ogra.org.pk, Finance Division, ARY News, Dawn.com")

if __name__ == '__main__':
    main()
