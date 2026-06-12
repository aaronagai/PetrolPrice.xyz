"""
add_india.py
Creates/overwrites the India sheet in the Google Sheet.
Multi-city per date: Delhi, Mumbai, Chennai, Kolkata.

Sources: iocl.com, BPCL, HPCL, Goodreturns.in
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

# ── Data (latest first) ──────────────────────────────────────────────
# Prices: INR/litre
HEADER = ['date', 'city', 'entry', 'diesel']

ROWS = [
    ('2026-05-30', 'Delhi', 98.64, 91.58),    # [est] unchanged — no IOCL revision announced May 22-30
    ('2026-05-30', 'Mumbai', 107.59, 94.08),
    ('2026-05-30', 'Chennai', 104.57, 96.21),
    ('2026-05-30', 'Kolkata', 109.70, 96.07),
    ('2026-05-21', 'Delhi', 98.64, 91.58),    # confirmed BusinessToday May-21
    ('2026-05-21', 'Mumbai', 107.59, 94.08),
    ('2026-05-21', 'Chennai', 104.57, 96.21),
    ('2026-05-21', 'Kolkata', 109.70, 96.07),
    ('2026-05-16', 'Delhi', 98.64, 91.58),
    ('2026-05-16', 'Mumbai', 107.59, 94.08),
    ('2026-05-16', 'Chennai', 104.46, 96.11),
    ('2026-05-16', 'Kolkata', 109.7, 96.07),
    ('2026-05-15', 'Delhi', 97.77, 87.67),
    ('2026-05-15', 'Mumbai', 106.68, 90.03),
    ('2026-05-15', 'Chennai', 103.67, 92.39),
    ('2026-05-15', 'Kolkata', 108.7, 92.02),
    ('2026-05-01', 'Delhi', 94.77, 87.67),
    ('2026-05-01', 'Mumbai', 103.54, 90.03),
    ('2026-05-01', 'Chennai', 100.84, 92.39),
    ('2026-05-01', 'Kolkata', 105.45, 92.02),
    ('2026-04-01', 'Delhi', 94.77, 87.67),
    ('2026-04-01', 'Mumbai', 103.54, 90.03),
    ('2026-04-01', 'Chennai', 100.84, 92.39),
    ('2026-04-01', 'Kolkata', 105.45, 92.02),
    ('2026-03-01', 'Delhi', 94.77, 87.67),
    ('2026-03-01', 'Mumbai', 103.54, 90.03),
    ('2026-03-01', 'Chennai', 100.84, 92.39),
    ('2026-03-01', 'Kolkata', 105.45, 92.02),
    ('2026-02-01', 'Delhi', 94.77, 87.67),
    ('2026-02-01', 'Mumbai', 103.54, 90.03),
    ('2026-02-01', 'Chennai', 100.84, 92.39),
    ('2026-02-01', 'Kolkata', 105.45, 92.02),
    ('2026-01-01', 'Delhi', 94.77, 87.67),
    ('2026-01-01', 'Mumbai', 103.54, 90.03),
    ('2026-01-01', 'Chennai', 100.84, 92.39),
    ('2026-01-01', 'Kolkata', 105.45, 92.02),
    ('2025-12-01', 'Delhi', 94.77, 87.67),
    ('2025-12-01', 'Mumbai', 103.54, 90.03),
    ('2025-12-01', 'Chennai', 100.84, 92.39),
    ('2025-12-01', 'Kolkata', 105.45, 92.02),
    ('2025-11-01', 'Delhi', 94.77, 87.67),
    ('2025-11-01', 'Mumbai', 103.54, 90.03),
    ('2025-11-01', 'Chennai', 100.84, 92.39),
    ('2025-11-01', 'Kolkata', 105.45, 92.02),
    ('2025-10-01', 'Delhi', 94.77, 87.67),
    ('2025-10-01', 'Mumbai', 103.54, 90.03),
    ('2025-10-01', 'Chennai', 100.84, 92.39),
    ('2025-10-01', 'Kolkata', 105.45, 92.02),
    ('2025-09-01', 'Delhi', 94.77, 87.67),
    ('2025-09-01', 'Mumbai', 103.54, 90.03),
    ('2025-09-01', 'Chennai', 100.84, 92.39),
    ('2025-09-01', 'Kolkata', 105.45, 92.02),
    ('2025-08-01', 'Delhi', 94.77, 87.67),
    ('2025-08-01', 'Mumbai', 103.54, 90.03),
    ('2025-08-01', 'Chennai', 100.84, 92.39),
    ('2025-08-01', 'Kolkata', 105.45, 92.02),
    ('2025-07-01', 'Delhi', 94.77, 87.67),
    ('2025-07-01', 'Mumbai', 103.54, 90.03),
    ('2025-07-01', 'Chennai', 100.84, 92.39),
    ('2025-07-01', 'Kolkata', 105.45, 92.02),
    ('2025-06-01', 'Delhi', 94.77, 87.67),
    ('2025-06-01', 'Mumbai', 103.54, 90.03),
    ('2025-06-01', 'Chennai', 100.84, 92.39),
    ('2025-06-01', 'Kolkata', 105.45, 92.02),
    ('2025-05-01', 'Delhi', 94.77, 87.67),
    ('2025-05-01', 'Mumbai', 103.54, 90.03),
    ('2025-05-01', 'Chennai', 100.84, 92.39),
    ('2025-05-01', 'Kolkata', 105.45, 92.02),
    ('2025-04-01', 'Delhi', 94.77, 87.67),
    ('2025-04-01', 'Mumbai', 103.54, 90.03),
    ('2025-04-01', 'Chennai', 100.84, 92.39),
    ('2025-04-01', 'Kolkata', 105.45, 92.02),
    ('2025-03-01', 'Delhi', 94.77, 87.67),
    ('2025-03-01', 'Mumbai', 103.54, 90.03),
    ('2025-03-01', 'Chennai', 100.84, 92.39),
    ('2025-03-01', 'Kolkata', 105.45, 92.02),
    ('2025-02-01', 'Delhi', 94.77, 87.67),
    ('2025-02-01', 'Mumbai', 103.54, 90.03),
    ('2025-02-01', 'Chennai', 100.84, 92.39),
    ('2025-02-01', 'Kolkata', 105.45, 92.02),
    ('2025-01-01', 'Delhi', 94.77, 87.67),
    ('2025-01-01', 'Mumbai', 103.54, 90.03),
    ('2025-01-01', 'Chennai', 100.84, 92.39),
    ('2025-01-01', 'Kolkata', 105.45, 92.02),
]

YELLOW_ROWS = []  # 0-based row indices (relative to ROWS) to highlight yellow

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('india')
        print("Found existing India sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new India sheet...")
        ws = sh.add_worksheet(title='india', rows=max(len(ROWS)+100, 500), cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    batch_size = 500
    for i in range(0, len(all_rows), batch_size):
        batch = all_rows[i:i+batch_size]
        ws.update(batch, f'A{i+1}', value_input_option='USER_ENTERED')
        time.sleep(1)

    ws.format('A1:Z500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('C2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:Z{i+2}', yellow)
        time.sleep(0.3)

    print(f'\n✅ India sheet written — {len(ROWS)} rows + header.')
    print('Prices: INR/litre')
    print('Sources: iocl.com, BPCL, HPCL, Goodreturns.in')

if __name__ == '__main__':
    main()
