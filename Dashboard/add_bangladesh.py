"""
add_bangladesh.py
Creates/overwrites the Bangladesh sheet in the Google Sheet with
historical BPC pump prices (BDT/litre) from Jan 2025 to latest.
Prices change on the 1st of each month under the auto-pricing formula;
April 2026 had an emergency mid-month hike on the 19th.
"""

import os, pickle, time, datetime
import gspread
from google.auth.transport.requests import Request

SPREADSHEET_ID   = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0'
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TOKEN_FILE       = os.path.join(BASE_DIR, 'token.pickle')
CREDENTIALS_FILE = os.path.join(BASE_DIR, 'oauth_credentials.json')

# ── Auth ──────────────────────────────────────────────────────────────────────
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
# Columns: Date | Petrol | Diesel
# Source: BSS / EMRD official gazette announcements
# Unit: BDT per litre
HEADER = ['date', 'regular', 'diesel']

ROWS = [
    # Auto-pricing reversal post-Hormuz: petrol back to Feb level; diesel returned to baseline
    ('2026-05-23', 116, 100),  # petrol confirmed 116 BDT — BPC / GlobalPetrolPrices May 23; diesel est. baseline
    # Emergency hike — Iran/Hormuz oil shock; +Tk15–20 across board
    ('2026-04-19', 135, 115),
    # Monthly auto-price: -Tk2 across all products
    ('2026-02-01', 116, 100),
    # Monthly auto-price: -Tk2 across all products
    ('2026-01-01', 118, 102),
    # Monthly auto-price: +Tk2 across all products
    ('2025-12-01', 120, 104),
    # Monthly auto-price: petrol/diesel cut
    ('2025-06-01', 118, 102),
    # Monthly auto-price: -Tk1 across all products
    ('2025-05-01', 121, 104),
    # Monthly auto-price: +Tk1 across all products
    ('2025-02-01', 122, 105),
    # Jan 2025 baseline (carried over from Dec 2024)
    ('2025-01-01', 121, 104),
]

# ── Main ──────────────────────────────────────────────────────────────────────
def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    # Get or create Bangladesh sheet
    try:
        ws = sh.worksheet('bangladesh')
        print("Found existing Bangladesh sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Bangladesh sheet...")
        ws = sh.add_worksheet(title='bangladesh', rows=50, cols=10)

    time.sleep(1)

    # Write header + data
    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:D500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    print(f"\n✅ Bangladesh sheet written — {len(ROWS)} price rows + header.")
    print("Prices are BDT per litre.")

if __name__ == '__main__':
    main()
