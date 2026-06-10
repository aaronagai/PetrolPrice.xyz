"""
add_srilanka.py
Creates/overwrites the Sri Lanka sheet in the Google Sheet with
historical CPC pump prices (LKR/litre) from Jan 2025 to latest.
Source: ceypetco.gov.lk/historical-prices/ (official CPC gazette)
Products: Petrol 92 (LP 92) and Lanka Auto Diesel (LAD) — standard grades.
Rows with only kerosene/Super Diesel/LIK changes are de-duplicated.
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

# ── Data (latest first) ───────────────────────────────────────────────────────
# Columns: Date | RON92 | Diesel
# Source: CPC official gazette — ceypetco.gov.lk/historical-prices/
# Unit: LKR per litre
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    # CPC hike effective midnight May 30: 92=434 (+24), Diesel=407 (+15) (Newsfirst / NewWire confirmed)
    ('2026-05-30', 434, 407),
    # Iran/Hormuz shock hike: +12 petrol, +10 diesel
    ('2026-05-03', 410, 392),
    # Mid-month revision: petrol 317→398, diesel 303→382
    ('2026-03-22', 398, 382),
    # Big hike: petrol 293→317, diesel 281→303
    ('2026-03-10', 317, 303),
    # Monthly revision
    ('2026-03-01', 293, 281),
    # Monthly revision
    ('2026-02-01', 292, 277),
    # Monthly revision
    ('2026-01-06', 294, 279),
    # Monthly revision
    ('2025-11-01', 294, 277),
    # Monthly revision: diesel drop
    ('2025-10-01', 299, 277),
    # Monthly revision
    ('2025-09-01', 299, 283),
    # Monthly revision
    ('2025-07-01', 305, 289),
    # Monthly revision: petrol 299→293, diesel 286→274
    ('2025-04-30', 293, 274),
    # Monthly revision
    ('2025-04-01', 299, 286),
    # Monthly revision
    ('2025-02-01', 309, 286),
    # Jan 2025 baseline
    ('2025-01-01', 309, 286),
]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('sri_lanka')
        print("Found existing Sri Lanka sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Sri Lanka sheet...")
        ws = sh.add_worksheet(title='sri_lanka', rows=50, cols=10)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:D500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    print(f"\n✅ Sri Lanka sheet written — {len(ROWS)} price rows + header.")
    print("Source: CPC official gazette (ceypetco.gov.lk)")

if __name__ == '__main__':
    main()
