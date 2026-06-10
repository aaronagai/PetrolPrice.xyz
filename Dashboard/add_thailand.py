"""
add_thailand.py
Creates/overwrites the Thailand sheet in the Google Sheet.
EPPO/OFFO daily retail price caps.

Sources: eppo.go.th, PTT, GlobalPetrolPrices.com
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
# Prices: THB/litre
HEADER = ['date', 'entry', 'regular', 'premium', 'e20', 'e85', 'diesel', 'diesel_plus']

ROWS = [
    # May 30 5am adjustment: G91 -0.70→42.53, G95 -0.70→42.90, Diesel -0.50→40.70, DieselPlus -1.00→58.25 (Nation Thailand confirmed)
    ('2026-05-31', 42.53, 42.90, 53.44, 37.90, 33.84, 40.70, 58.25),  # Thairanked May-31 confirmed unchanged
    ('2026-05-30', 42.53, 42.90, 53.44, 37.90, 33.84, 40.70, 58.25),  # confirmed (Nation Thailand / PTT)
    # ~May 24 intermediate adjustment [est]: G91 -0.45→43.23, G95 -0.45→43.60, E20/E85 increased, G98/Diesel adjusted
    ('2026-05-29', 43.23, 43.60, 54.14, 37.90, 33.84, 41.20, 59.25),  # [est] back-calc from May-30 drop
    ('2026-05-28', 43.23, 43.60, 54.14, 37.90, 33.84, 41.20, 59.25),
    ('2026-05-27', 43.23, 43.60, 54.14, 37.90, 33.84, 41.20, 59.25),
    ('2026-05-26', 43.23, 43.60, 54.14, 37.90, 33.84, 41.20, 59.25),
    ('2026-05-25', 43.23, 43.60, 54.14, 37.90, 33.84, 41.20, 59.25),
    ('2026-05-24', 43.23, 43.60, 54.14, 37.90, 33.84, 41.20, 59.25),  # [est] intermediate adjustment ~May 24
    ('2026-05-23', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),  # confirmed unchanged (no PTT/EPPO adjustment May 22-23)
    ('2026-05-22', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),  # confirmed unchanged
    ('2026-05-21', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),
    ('2026-05-20', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),
    ('2026-05-19', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),
    ('2026-05-18', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),
    ('2026-05-17', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),
    ('2026-05-16', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),
    ('2026-05-15', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),
    ('2026-05-14', 43.68, 44.05, 56.79, 37.05, 32.99, 41.45, 61.95),
    ('2026-05-13', 42.98, 43.35, 56.09, 36.35, 32.29, 40.75, 61.25),
    ('2026-05-09', 42.08, 42.45, 55.19, 35.45, 31.39, 39.95, 61.25),
    ('2026-05-01', 42.93, 43.3, 56.04, 36.3, 32.24, 40.8, 62.1),
    ('2026-04-24', 42.08, 42.45, 56.04, 35.45, 31.39, 40.2, 62.1),
    ('2026-04-21', 42.08, 42.45, 56.04, 35.45, 31.39, 41.7, 64.1),
    ('2026-04-17', 42.08, 42.45, 56.04, 35.45, 31.39, 42.9, 65.3),
    ('2026-04-11', 42.58, 42.95, 56.54, 35.95, 31.89, 44.4, 66.8),
    ('2026-04-09', 43.58, 43.95, 57.54, 38.95, 34.89, 48.4, 68.8),
    ('2026-04-05', 43.58, 43.95, 57.54, 38.95, 34.89, 50.54, 70.94),
    ('2026-04-04', 43.58, 43.95, 57.54, 38.95, 34.89, 47.74, 66.14),
    ('2026-04-03', 43.58, 43.95, 57.54, 38.95, 35.69, 47.74, 66.14),
    ('2026-04-02', 42.88, 43.25, 57.54, 38.25, 34.99, 44.24, 62.14),
    ('2026-03-31', 41.68, 42.05, 57.54, 37.05, 33.79, 40.74, 58.64),
    ('2026-03-26', 40.68, 41.05, 57.54, 36.05, 32.79, 38.94, 56.84),
    ('2026-03-24', 34.68, 35.05, 49.54, 30.05, 26.79, 32.94, 48.84),
    ('2026-03-21', 32.68, 33.05, 49.54, 28.05, 24.79, 31.14, 46.84),
    ('2026-03-18', 31.68, 32.05, 49.54, 27.05, 23.79, 30.44, 46.14),
    ('2026-03-10', 30.68, 31.05, 49.54, 27.84, 25.79, 29.94, 45.64),
    ('2026-02-18', 30.18, 30.55, 49.54, 28.34, 26.29, 29.94, 45.64),
    ('2026-01-09', 30.48, 30.85, 49.54, 28.64, 26.59, 29.94, 45.64),
    ('2025-12-24', 30.98, 31.35, 49.54, 29.14, 27.09, 30.44, 45.64),
    ('2025-10-21', 31.48, 31.85, 49.54, 29.64, 27.59, 30.94, 45.64),
    ('2025-10-04', 31.78, 32.15, 49.84, 29.94, 27.89, 31.44, 45.64),
    ('2025-09-24', 32.28, 32.65, 49.84, 30.44, 28.39, 31.94, 46.14),
    ('2025-08-22', 32.58, 32.95, 49.84, 30.74, 28.69, 31.94, 46.14),
    ('2025-08-09', 32.18, 32.55, 49.84, 30.34, 28.69, 31.94, 46.14),
    ('2025-08-06', 32.48, 32.85, 49.84, 30.64, 28.99, 31.94, 46.14),
    ('2025-08-05', 32.88, 33.25, 49.84, 31.04, 29.39, 31.94, 46.14),
    ('2025-08-01', 32.48, 32.85, 49.84, 30.64, 28.99, 31.94, 46.14),
    ('2025-07-24', 32.08, 32.45, 49.84, 30.24, 28.59, 31.94, 46.14),
    ('2025-07-02', 32.48, 32.85, 49.84, 30.64, 28.99, 31.94, 46.14),
    ('2025-06-26', 32.78, 33.15, 49.84, 30.94, 29.29, 31.94, 46.14),
    ('2025-06-24', 33.28, 33.65, 49.84, 31.44, 29.79, 31.94, 46.14),
    ('2025-06-20', 32.88, 33.25, 49.54, 31.04, 29.39, 31.94, 46.14),
    ('2025-06-13', 32.58, 32.95, 49.24, 30.74, 29.09, 31.94, 46.14),
    ('2025-05-22', 32.18, 32.55, 48.84, 30.34, 28.69, 31.94, 46.14),
    ('2025-04-12', 32.48, 32.85, 48.84, 30.64, 28.99, 31.94, 46.14),
    ('2025-04-09', 32.78, 33.15, 48.84, 30.94, 29.29, 31.94, 46.14),
    ('2025-04-04', 33.28, 33.65, 48.84, 31.44, 29.79, 31.94, 46.14),
    ('2025-03-28', 33.78, 34.15, 49.34, 31.94, 30.29, 32.44, 46.64),
    ('2025-03-11', 34.28, 34.65, 49.84, 32.44, 30.79, 32.94, 47.14),
    ('2025-03-06', 34.58, 34.95, 49.84, 32.74, 31.19, 32.94, 47.14),
    ('2025-02-28', 34.98, 35.35, 49.84, 33.14, 31.69, 32.94, 47.14),
    ('2025-02-20', 35.28, 35.65, 49.84, 33.44, 32.09, 32.94, 47.14),
    ('2025-02-06', 34.98, 35.35, 49.84, 33.14, 32.09, 32.94, 47.14),
    ('2025-01-23', 35.38, 35.75, 49.84, 33.54, 32.59, 32.94, 47.14),
    ('2025-01-15', 35.78, 36.15, 49.84, 33.94, 33.09, 32.94, 47.14),
    ('2025-01-11', 35.28, 35.65, 49.84, 33.44, 33.09, 32.94, 47.14),
    ('2025-01-03', 35.58, 35.95, 49.84, 33.84, 33.59, 32.94, 47.14),
]

YELLOW_ROWS = []  # 0-based row indices (relative to ROWS) to highlight yellow

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('thailand')
        print("Found existing Thailand sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Thailand sheet...")
        ws = sh.add_worksheet(title='thailand', rows=max(len(ROWS)+100, 500), cols=12)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    batch_size = 500
    for i in range(0, len(all_rows), batch_size):
        batch = all_rows[i:i+batch_size]
        ws.update(f'A{i+1}', batch, value_input_option='USER_ENTERED')
        time.sleep(1)

    ws.format('A1:Z500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:Z{i+2}', yellow)
        time.sleep(0.3)

    print(f'\n✅ Thailand sheet written — {len(ROWS)} rows + header.')
    print('Prices: THB/litre')
    print('Sources: eppo.go.th, PTT, GlobalPetrolPrices.com')

if __name__ == '__main__':
    main()
