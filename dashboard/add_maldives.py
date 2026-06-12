"""
add_maldives.py
Creates/overwrites the Maldives sheet in the Google Sheet.
Prices are pump prices at FSM (Fuel Supplies Maldives) sheds in Maldivian Rufiyaa (MVR/litre).

FSM is a subsidiary of STO (State Trading Organisation). Prices are revised
periodically (no fixed schedule) based on global crude movements and import costs.

DATA NOTES:
- Mid-2025 detailed revision dates not publicly archived; stable ~13.50/13.92 range.
- Mar 5, 2026: single biggest hike in recent history (+26% diesel) due to Hormuz shock.
- May 2026: significant rollback as global oil prices eased post-peak.

Sources: edition.mv, atolltimes.mv, psmnews.mv, standard.mv, mmj.mv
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
# FSM pump prices (MVR per litre)
# Source: edition.mv, atolltimes.mv, psmnews.mv, standard.mv
# Unit: MVR per litre
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-05-01', 14.73, 15.07),  # Post-Hormuz rollback; psmnews.mv confirmed
    ('2026-03-05', 16.01, 17.54),  # Hormuz shock hike; +26% diesel; edition.mv confirmed
    ('2025-03-23', 13.50, 13.92),  # Petrol cut only; diesel unchanged; atolltimes.mv confirmed
    ('2025-01-01', 13.98, 13.92),  # Baseline (carried from late 2024)
]

# No yellow rows — all prices confirmed from published sources
YELLOW_ROWS = []

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('maldives')
        print("Found existing Maldives sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Maldives sheet...")
        ws = sh.add_worksheet(title='maldives', rows=50, cols=10)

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

    print(f"\n✅ Maldives sheet written — {len(ROWS)} rows + header.")
    print("Prices: FSM (Fuel Supplies Maldives) pump prices in MVR/litre.")
    print("Sources: edition.mv, atolltimes.mv, psmnews.mv, standard.mv")

if __name__ == '__main__':
    main()
