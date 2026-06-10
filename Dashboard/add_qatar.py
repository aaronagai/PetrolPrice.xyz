"""
add_qatar.py
Creates/overwrites the Qatar sheet in the Google Sheet.
Prices are QatarEnergy (WOQOD) official monthly pump prices in
Qatari Riyal (QAR/litre), effective the 1st of each month.

Qatar fuel prices are reviewed and set monthly by QatarEnergy
(formerly Qatar Petroleum), announced on the last day of each
month and taking effect from the 1st of the following month.
Prices align with international crude oil benchmarks. All WOQOD
stations nationwide charge the same rates.

FUEL TYPES:
  Premium 91 — economy unleaded (RON 91)
  Super 95   — standard unleaded (RON 95, most common)
  Diesel     — auto diesel

NOTE on 2024: Prices were completely flat all year (91=1.95,
95=2.10, Diesel=2.05). A single Jan-2024 anchor row is used.

Yellow rows = intermediate 2025 months estimated from trend
(confirmed sources available for Mar, Jun, Sep–Dec 2025 and
all 2026 months).

Sources: QatarEnergy (qatarenergy.qa), Qatar News Agency (QNA),
         Khaleej Times, qataralive.com, qatarguides.qa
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
# QatarEnergy official WOQOD pump prices (QAR per litre)
# All prices effective from the 1st of the stated month.
HEADER = ['date', 'entry', 'regular', 'diesel']

ROWS = [
    # 2026
    ('2026-06-01', 2.00, 2.10, 2.05),  # confirmed — QatarEnergy / Peninsula Qatar May-31; 91 +0.10, others unchanged
    ('2026-05-01', 1.90, 2.10, 2.05),  # confirmed — QatarEnergy via QNA
    ('2026-04-01', 1.85, 2.05, 2.05),  # confirmed — QatarEnergy via QNA
    ('2026-03-01', 1.85, 1.90, 2.05),  # confirmed — QatarEnergy via QNA
    ('2026-02-01', 1.80, 1.85, 1.90),  # confirmed — QatarEnergy via QNA
    ('2026-01-01', 1.95, 2.00, 2.00),  # confirmed — QatarEnergy via QNA
    # 2025
    ('2025-12-01', 2.00, 2.05, 2.05),  # confirmed — QatarEnergy via QNA
    ('2025-11-01', 1.95, 2.00, 2.05),  # confirmed — QatarEnergy via QNA
    ('2025-10-01', 2.00, 2.05, 2.05),  # confirmed — QatarEnergy via QNA
    ('2025-09-01', 1.95, 2.00, 2.05),  # confirmed — QatarEnergy via QNA (unchanged from Aug)
    ('2025-08-01', 1.95, 2.00, 2.05),  # confirmed — QatarEnergy via QNA (unchanged from Jul)
    ('2025-07-01', 1.95, 2.00, 2.05),  # confirmed — QatarEnergy via QNA
    ('2025-06-01', 1.90, 1.95, 1.90),  # confirmed — Khaleej Times / qataralive.com
    ('2025-05-01', 1.90, 1.95, 1.90),  # estimated — "below QAR 2.00" per multiple sources
    ('2025-04-01', 2.00, 2.05, 2.00),  # estimated — transitional from Mar to Jun trend
    ('2025-03-01', 2.05, 2.10, 2.05),  # confirmed — Khaleej Times
    ('2025-02-01', 2.05, 2.10, 2.05),  # estimated — consistent with Jan→Mar trend
    ('2025-01-01', 1.95, 2.10, 2.05),  # confirmed — unchanged from Dec 2024 flat year
    # 2024 (anchor row — prices flat all year at these levels)
    ('2024-01-01', 1.95, 2.10, 2.05),  # confirmed — QatarEnergy; flat all 2023 & 2024
]

# Yellow rows (0-based index in ROWS) — estimated values
YELLOW_ROWS = [12, 13, 15]  # May 2025, Apr 2025, Feb 2025

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('qatar')
        print("Found existing Qatar sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Qatar sheet...")
        ws = sh.add_worksheet(title='qatar', rows=60, cols=7)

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

    print(f"\n✅ Qatar sheet written — {len(ROWS)} rows + header.")
    print("Prices: QAR/litre. QatarEnergy (WOQOD) monthly retail prices.")
    print("Sources: qatarenergy.qa, Qatar News Agency, Khaleej Times, qataralive.com")

if __name__ == '__main__':
    main()
