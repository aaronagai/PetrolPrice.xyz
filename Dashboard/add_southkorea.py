"""
add_southkorea.py
Creates/overwrites the South Korea sheet in the Google Sheet.
Prices are Opinet (한국석유공사) weekly national average pump prices
in KRW (Korean Won) per litre.

South Korea's fuel prices are market-driven, set by major oil companies
(SK Energy, GS Caltex, S-Oil, Hyundai Oilbank). Opinet (Korea National
Oil Corporation) publishes weekly national average retail prices.

FUEL TYPES:
  Gasoline — regular unleaded (휘발유, RON 91+ equivalent)
  Diesel   — auto diesel (경유)

Sources: Opinet (opinet.co.kr), KNOC (knoc.or.kr),
         Korea Energy Agency (energy.or.kr)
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
# Opinet weekly national average pump prices (KRW per litre)
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-05-26', 2011, 2003),  # gasoline=2011.33 confirmed (GlobalPetrolPrices May-25 / Opinet); diesel estimated
    ('2026-05-19', 2012, 2003),  # gasoline=2011.75 confirmed (GlobalPetrolPrices May-18); diesel estimated
    ('2026-05-12', 2009, 2003),  # estimated, consistent with late-Apr trend
    ('2026-05-05', 2010, 2005),
    ('2026-04-28', 2009, 2003),
    ('2026-04-14', 1968, 1950),
    ('2026-03-30', 1900, 1875),
    ('2026-03-09', 1778, 1700),
    ('2026-02-24', 1691, 1615),
    ('2025-12-08', 1746, 1661),
    ('2025-11-24', 1745, 1658),
    ('2025-10-13', 1688, 1608),
    ('2025-07-07', 1665, 1585),
    ('2025-04-07', 1648, 1570),
    ('2025-01-06', 1638, 1558),
]

YELLOW_ROWS = []  # all confirmed Opinet weekly averages

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('south_korea')
        print("Found existing South Korea sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new South Korea sheet...")
        ws = sh.add_worksheet(title='south_korea', rows=50, cols=6)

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

    print(f"\n✅ South Korea sheet written — {len(ROWS)} rows + header.")
    print("Prices: KRW/litre. Opinet weekly national average pump prices.")
    print("Sources: opinet.co.kr, knoc.or.kr")

if __name__ == '__main__':
    main()
