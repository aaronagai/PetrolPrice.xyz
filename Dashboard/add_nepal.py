"""
add_nepal.py
Creates/overwrites the Nepal sheet in the Google Sheet with
historical NOC pump prices (NRs/litre, Kathmandu/Pokhara/Dipayal — Category C)
from Jan 2025 to latest.
Source: noc.org.np (official NOC), kokil.com.np/tools/nepal-fuel-price,
        Kathmandu Post fortnightly revision articles.
NOC revises prices every ~15 days based on Indian Oil Corporation invoices.
Only rows where petrol OR diesel changed are included (no duplicates).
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
# Kathmandu/Pokhara/Dipayal (Category C — highest tier)
# Source: noc.org.np + kokil.com.np (NOC official) + Kathmandu Post
# Unit: NRs per litre (whole numbers — NOC sets prices in 1 NRs increments)
#
# Apr-May 2026: confirmed from kokil.com.np.
# 2025/early 2026: reconstructed by applying each fortnightly NOC ±NRs change
# to the confirmed May 2026 anchor working backwards.
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-05-02', 217, 225),   # confirmed NOC — kokil.com.np
    ('2026-04-16', 219, 237),   # confirmed NOC — kokil.com.np (diesel +30 Hormuz shock)
    ('2026-04-10', 219, 207),   # confirmed NOC — kokil.com.np (+17 petrol, +25 diesel)
    ('2026-04-02', 202, 182),   # confirmed NOC — kokil.com.np (+15 petrol, +15 diesel)
    ('2026-03-26', 187, 167),   # est from chain (+15 petrol, +15 diesel)
    ('2026-03-15', 172, 152),   # confirmed petrol (kokil); est diesel from chain (+10 diesel)
    ('2026-02-15', 157, 142),   # est from chain (+1 petrol, -4 diesel)
    ('2026-02-01', 156, 146),   # est from chain (diesel only: Feb 1 = Feb 15 + 4)
    ('2026-01-15', 156, 143),   # est from chain (-3 petrol, -1 diesel from Jan 1)
    ('2026-01-01', 159, 144),   # est from chain
    # Sep-Dec 2025: kokil.com.np table has gap; Nov 15 confirmed by Kathmandu Post
    ('2025-11-15', 161, 144),   # est (+2 petrol, +3 diesel from Aug 31)
    ('2025-08-31', 159, 141),   # est (diesel -4 from Aug 16)
    ('2025-08-16', 159, 145),   # est (+2 petrol, -1 diesel from Aug 1)
    ('2025-08-01', 157, 146),   # est (-1 petrol, +2 diesel from Jul 16)
    ('2025-07-16', 158, 144),   # est (-5 petrol, -1 diesel from Jul 1)
    ('2025-07-01', 163, 145),   # est (+5 petrol, +4 diesel from Jun 16)
    ('2025-06-16', 158, 141),   # est (+1 petrol, +2 diesel from Jun 2)
    ('2025-06-02', 157, 139),   # est (+2 petrol, +1 diesel from May 16)
    ('2025-05-16', 155, 138),   # est (-1 petrol, -3 diesel from May 2)
    ('2025-05-02', 156, 141),   # est (-2 petrol, -1 diesel from Apr 16)
    ('2025-04-16', 158, 142),   # est (-3 petrol, -5 diesel from Mar 15)
    ('2025-03-15', 161, 147),   # est (-5 petrol, -5 diesel from Feb 15)
    ('2025-02-15', 166, 152),   # est (+1 petrol from Jan 31)
    ('2025-01-31', 165, 156),   # est (+2 petrol, +4 diesel from Jan 15)
    ('2025-01-15', 163, 152),   # est (+2 petrol, +3 diesel from Dec 31)
    # Dec 31 2024 baseline
    ('2024-12-31', 161, 149),   # est — kokil confirms Jan 31 2024: 170/158; eased ~9 NRs by year-end
]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('nepal')
        print("Found existing Nepal sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Nepal sheet...")
        ws = sh.add_worksheet(title='nepal', rows=60, cols=10)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:D500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0'}})

    print(f"\n✅ Nepal sheet written — {len(ROWS)} price rows + header.")
    print("Prices: Kathmandu/Pokhara/Dipayal (Category C — highest tier).")
    print("Source: NOC official + Kathmandu Post fortnightly articles.")

if __name__ == '__main__':
    main()
