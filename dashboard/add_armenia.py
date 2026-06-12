"""
add_armenia.py
Creates/overwrites the Armenia sheet in the Google Sheet.
Prices are national average retail pump prices in Armenian Dram (AMD/litre).

Armenia fuel pricing structure:
  Armenia is NOT an EU member. Fuel prices are market-driven with no
  government price cap. Armenia has no domestic oil production and imports
  all fuel, primarily via Georgia from Russia, Iran, and international
  markets. Supply routes were disrupted during the 2020 Nagorno-Karabakh
  war (Sep–Nov 2020), causing brief shortages.

  Grades tracked:
    AI-95 (RON 95) — dominant retail grade → 'regular'
    AI-98 (RON 98) — premium grade; est. as regular + AMD 50 → 'premium'
    Diesel (ДT)    — standard auto diesel → 'diesel'

  NOTE: All rows are estimated. GlobalPetrolPrices.com tracks Armenia
    monthly (not weekly). Jun 2026 anchors: gasoline 550 AMD/L,
    diesel 590 AMD/L (confirmed from GPP).
  NOTE: premium (AI-98) estimated as regular + AMD 50 throughout.

AMD/USD rate context:
  2016: ~480 AMD/USD  |  2018: ~490 AMD/USD  |  2020: ~530 AMD/USD
  2021: ~510 AMD/USD  |  2022: ~430 AMD/USD (AMD strengthened due to
    Russian capital inflow after Ukraine invasion)
  2023: ~400 AMD/USD  |  2024: ~390 AMD/USD  |  2025: ~390 AMD/USD
  2026: ~368 AMD/USD (implied: 550 AMD at $1.492/L from GPP)

  The AMD/USD strengthening in 2022–2023 (due to Russian money inflows)
  partially offset rising global oil prices, keeping AMD pump prices
  relatively contained despite high international crude.

Key price events:
  ~2020: COVID-era low; gasoline ~280 AMD/L
  2022-Jun: oil + AMD paradox — prices rose but less than global trend
  2026-06: Hormuz crisis drives diesel (590) above gasoline (550)

Currency: AMD (Armenian Dram) per litre.

Sources:
  GlobalPetrolPrices.com/Armenia (monthly updates)
  autotraveler.ru Armenia fuel price data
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
# Armenia national average retail pump prices (AMD/litre).
# regular = AI-95; premium = est. as regular + AMD 50;
# diesel = ДT standard auto diesel.
# ALL ROWS ESTIMATED — GPP Jun 2026 gas/diesel confirmed; all others interpolated.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2026 — Hormuz crisis; diesel now more expensive than gasoline ─────────
    ('2026-06-01', 550, 600, 590),  # ANCHOR — GPP confirmed; premium est.
    ('2026-05-01', 545, 595, 582),  # est
    ('2026-04-01', 540, 590, 575),  # est — Hormuz spike
    ('2026-03-01', 535, 585, 560),  # est
    ('2026-02-01', 530, 580, 545),  # est
    ('2026-01-01', 528, 578, 535),  # est
    # ── 2025 — gradual price creep as AMD eased ──────────────────────────────
    ('2025-12-01', 525, 575, 530),  # est
    ('2025-11-01', 522, 572, 527),  # est
    ('2025-10-01', 520, 570, 524),  # est
    ('2025-09-01', 518, 568, 521),  # est
    ('2025-08-01', 515, 565, 518),  # est
    ('2025-07-01', 512, 562, 515),  # est
    ('2025-06-01', 510, 560, 512),  # est
    ('2025-05-01', 508, 558, 509),  # est
    ('2025-04-01', 505, 555, 506),  # est
    ('2025-03-01', 502, 552, 503),  # est
    ('2025-02-01', 500, 550, 500),  # est
    ('2025-01-01', 498, 548, 498),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 490, 540, 492),  # est — 2024 avg stable
    ('2024-01-08', 478, 528, 480),  # est
    ('2023-07-03', 468, 518, 472),  # est — AMD ~400/USD; prices rising
    ('2023-01-02', 460, 510, 465),  # est
    ('2022-07-04', 440, 490, 445),  # est — global oil spike but AMD strong (430/USD)
    ('2022-01-03', 400, 450, 395),  # est — pre-Ukraine; AMD ~510/USD
    ('2021-01-04', 340, 390, 325),  # est — COVID recovery
    ('2020-09-07', 295, 345, 275),  # est — Sep 2020 war (Nagorno-Karabakh); some disruption
    ('2020-05-04', 280, 330, 260),  # est — COVID-era low
    ('2020-01-06', 330, 380, 310),  # est — pre-COVID
    ('2019-01-07', 340, 390, 315),  # est — stable; AMD ~480/USD
    ('2018-10-01', 420, 470, 395),  # est — global oil peak (Iran sanctions)
    ('2018-01-08', 375, 425, 355),  # est
    ('2017-01-09', 345, 395, 320),  # est — recovering from oil crash
    ('2016-01-04', 305, 355, 285),  # est — post-oil-crash low; AMD ~480/USD
]

# All rows estimated (yellow)
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('armenia')
        print("Found existing Armenia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Armenia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='armenia', rows=80, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1)
                    print(f"  Rate limited — waiting {wait}s before retry {attempt + 2}/4...")
                    time.sleep(wait)
                else:
                    raise

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Armenia sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: AMD/litre. National average retail price.')
    print('NOTE: premium (AI-98) estimated as regular + AMD 50 throughout.')
    print('NOTE: Jun 2026 gasoline (550) and diesel (590) confirmed from GPP.')
    print('NOTE: Diesel > gasoline from 2026 (global diesel premium, Hormuz crisis).')
    print('Sources: GlobalPetrolPrices.com/Armenia | autotraveler.ru Armenia')

if __name__ == '__main__':
    main()
