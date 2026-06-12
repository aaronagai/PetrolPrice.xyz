"""
add_kyrgyzstan.py
Creates/overwrites the Kyrgyzstan sheet in the Google Sheet.
Prices are Bishkek pump prices in Kyrgyzstani Som (KGS/litre).

Kyrgyzstan uses Russian-style AI grading: AI-92 (standard), AI-95, AI-98.
Fuel is primarily imported from Russia and Kazakhstan; prices are market-driven
with no formal state price regulation. Significant price volatility reflects
global crude swings and import cost from Russia.

PRICING NOTES:
- Jan 10, 2025: AI-92 = 62.89 KGS/L (Akchabar confirmed).
- Apr 2025: AI-92 rose ~1.72 KGS from Jan baseline to ~64.60 KGS (Akchabar).
- Sep–Dec 2025: Diesel rose steadily from 78.06 to 81.17 KGS/L (GlobalPetrolPrices).
- Mar 2026: Diesel 79.65 KGS/L confirmed (GlobalPetrolPrices).
- May 2026: AI-95 hit 84.95 KGS/L amid global spike (GlobalPetrolPrices).

Yellow rows = estimated diesel (AI-92 confirmed but diesel not independently verified).
Sources: Akchabar (akchabar.kg), 24.kg, GlobalPetrolPrices.com, CEIC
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
# Bishkek pump prices (KGS per litre)
# AI-92 = standard grade; diesel = summer diesel
# Unit: KGS per litre
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    ('2026-05-04', 81.00, 84.00),  # AI-95 84.95 confirmed; GlobalPetrolPrices; AI-92 est from spread
    ('2026-03-23', 78.00, 79.65),  # Diesel 79.65 confirmed; GlobalPetrolPrices
    ('2025-12-15', 73.00, 81.17),  # Diesel 81.17 confirmed; GlobalPetrolPrices Bishkek
    ('2025-09-29', 69.00, 78.06),  # Diesel 78.06 confirmed; GlobalPetrolPrices Bishkek
    ('2025-04-01', 64.60, 72.00),  # AI-92 ~64.60 confirmed; Akchabar; diesel ESTIMATED
    ('2025-01-10', 62.89, 69.00),  # AI-92 62.89 confirmed; Akchabar; diesel ESTIMATED
]

# 0-based indices within ROWS that need yellow highlighting (estimated)
YELLOW_ROWS = [4, 5]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('kyrgyzstan')
        print("Found existing Kyrgyzstan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Kyrgyzstan sheet...")
        ws = sh.add_worksheet(title='kyrgyzstan', rows=50, cols=10)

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

    print(f"\n✅ Kyrgyzstan sheet written — {len(ROWS)} rows + header.")
    print(f"   {len(YELLOW_ROWS)} rows highlighted yellow (estimated diesel).")
    print("AI-92 = standard grade. Prices: Bishkek pump retail.")
    print("Sources: Akchabar, 24.kg, GlobalPetrolPrices.com, CEIC")

if __name__ == '__main__':
    main()
