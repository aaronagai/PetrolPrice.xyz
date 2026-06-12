"""
add_afghanistan.py
Creates/overwrites the Afghanistan sheet in the Google Sheet.
Prices are Kabul pump prices in Afghan Afghani (AFN/litre).

Afghanistan has no central official pricing authority — fuel is market-driven,
imported primarily from Iran, Turkmenistan, and Uzbekistan. The Taliban
government does not publish systematic price bulletins. Prices vary by region;
Kabul is used as the reference city.

DATA NOTES:
- 2025 prices are estimates based on reported stable market levels (~55 AFN petrol).
- Apr 2026: Hormuz shock + ban on low-quality imports caused petrol to surge
  from ~55 AFN to 67 AFN (Xinhua, Hasht-e Subh, DD News, Apr 2026).
- Diesel tracked higher than petrol throughout the period.

Yellow rows = estimated (no systematic public archive exists for 2025).
Sources: Xinhua (english.news.cn), Hasht-e Subh (8am.media),
         DD News (newsonair.gov.in), AOGC (aogc.gov.af), GlobalPetrolPrices.com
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
# Kabul market pump prices (AFN per litre)
# Source: Xinhua, Hasht-e Subh, DD News, AOGC, GlobalPetrolPrices
# Unit: AFN per litre
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-04-05', 67.00, 69.00),  # Hormuz shock + import ban; Xinhua confirmed
    ('2025-10-01', 56.00, 59.00),  # ESTIMATED
    ('2025-07-01', 55.00, 58.00),  # ESTIMATED
    ('2025-04-01', 55.00, 58.00),  # ESTIMATED
    ('2025-01-01', 55.00, 57.00),  # ESTIMATED
]

# 0-based indices within ROWS that need yellow highlighting (estimated)
YELLOW_ROWS = [1, 2, 3, 4]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('afghanistan')
        print("Found existing Afghanistan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Afghanistan sheet...")
        ws = sh.add_worksheet(title='afghanistan', rows=50, cols=10)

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

    print(f"\n✅ Afghanistan sheet written — {len(ROWS)} rows + header.")
    print(f"   {len(YELLOW_ROWS)} rows highlighted yellow (estimated).")
    print("Prices are Kabul market rates (vary by region/supply chain).")
    print("Sources: Xinhua, Hasht-e Subh, DD News, AOGC, GlobalPetrolPrices.com")

if __name__ == '__main__':
    main()
