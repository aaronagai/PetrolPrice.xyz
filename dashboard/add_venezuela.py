"""
add_venezuela.py
Creates/overwrites the Venezuela sheet in the Google Sheet.
Prices are government-set pump prices in Venezuelan Bolívar (VES/litre).

Venezuela fuel pricing — CRITICAL CONTEXT:
  Venezuela operates a TIERED PRICING SYSTEM with official government
  rates FAR below market reality:

  Official Rate (reported by GPP):
    - VES 0.1 USD/L for first 120L/month (Fatherland Card holders)
    - VES 0.84 (≈$0.035) for additional fuel
    These prices have not changed meaningfully since price controls began.

  BLACK MARKET REALITY:
    - Actual market rates: VES 100-200+ per USD (vs official ~24 VES/USD)
    - Fuel shortages endemic since 2016 (Maduro regime, sanctions, PDVSA collapse)
    - Black market fuel prices exceed GLOBAL AVERAGES (opposite of "cheap")

  NOTE: Venezuela's official "low" prices are STATE-CONTROLLED FICTION.
    The real price for fuel outside the rationed 120L/month tier is
    vastly higher. GPP reports only the official rate.

  This sheet uses GPP's official rates (0.84 VES/L = $0.035) but note:
    - These prices do NOT reflect actual market conditions
    - Fuel shortages mean availability ≠ price
    - Black market rates 10-50x higher than official

Currency: VES (Venezuelan Bolívar Soberano) per litre — OFFICIAL RATE ONLY.
NOTE: Venezuela redenominated from VEF to VES in 2021 (1 VES = 1,000,000 VEF).

Sources:
  GlobalPetrolPrices.com/Venezuela (official government rate; unrealistic)
  NOTE: Real market rates unavailable / black market only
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

HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── OFFICIAL RATE ONLY — Black market rates 10-50x higher ───────────────
    ('2026-06-01', 0.84, 0.92, 0.80),   # ANCHOR — GPP official (frozen, unrealistic)
    ('2026-01-01', 0.84, 0.92, 0.80),   # est — official rate unchanged for years
    ('2025-06-01', 0.84, 0.92, 0.80),   # est — flat
    ('2024-06-01', 0.84, 0.92, 0.80),   # est
    ('2023-06-01', 0.84, 0.92, 0.80),   # est
    ('2022-06-01', 0.84, 0.92, 0.80),   # est — official rate frozen during Hormuz
    ('2021-06-01', 0.84, 0.92, 0.80),   # est
    ('2020-06-01', 0.84, 0.92, 0.80),   # est — COVID period; official unchanged
    ('2019-01-01', 0.50, 0.58, 0.47),   # est — pre-2020 official rate lower
    ('2018-01-01', 0.30, 0.38, 0.28),   # est
    ('2017-01-01', 0.10, 0.18, 0.09),   # est — early price control era
    ('2016-06-01', 0.05, 0.13, 0.04),   # est — data start (pre-hyperinflation peak)
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('venezuela')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='venezuela', rows=40, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    time.sleep(65 * (attempt + 1))
                else:
                    raise

    time.sleep(1)
    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)
    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n⚠️ Venezuela sheet written — {len(ROWS)} rows + header.')
    print('Prices: VES/litre. OFFICIAL GOVERNMENT RATE ONLY (unrealistic).')
    print('⚠️  WARNING: These prices do NOT reflect market reality.')
    print('⚠️  Black market rates 10-50x higher; fuel shortages endemic since 2016.')
    print('⚠️  Official rate frozen for years; CPP (120L/month) at $0.035 is propaganda.')
    print('Sources: GlobalPetrolPrices.com/Venezuela (official propaganda rate)')

if __name__ == '__main__':
    main()
