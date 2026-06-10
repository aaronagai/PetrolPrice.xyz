"""
add_azerbaijan.py
Creates/overwrites the Azerbaijan sheet in the Google Sheet.
Prices are official regulated pump prices in Azerbaijani Manat (AZN/litre).

Azerbaijan fuel pricing structure:
  Azerbaijan is a significant oil producer (State Oil Company of the
  Azerbaijan Republic — SOCAR). Domestic fuel prices are set by the
  government and kept well below international market levels via subsidy.

  The AZN (New Azerbaijani Manat) was redenominated in January 2006
  (1 new AZN = 5,000 old AZN). The currency was pegged at ~0.78 AZN/USD
  from 2006 until January 2016, when the central bank (CBA) shifted to a
  managed float. Two devaluations in 2015 brought the rate to ~1.55/USD,
  then ~1.70/USD. Since 2017, AZN has been effectively pegged at
  1.70 AZN/USD.

  Grades tracked:
    AI-95 (RON 95, Benzin 95) — standard petrol → 'regular'
    AI-98 (RON 98, Benzin 98) — premium grade; est. as regular + AZN 0.15 → 'premium'
    Dizel (diesel)             — standard auto diesel → 'diesel'

  NOTE: All rows are estimated. GlobalPetrolPrices.com tracks Azerbaijan
    monthly (not weekly). Jun 2026 anchors: gasoline 1.150 AZN/L,
    diesel 1.100 AZN/L (confirmed from GPP).
  NOTE: premium (AI-98) estimated as regular + AZN 0.15 throughout.
  NOTE: Because prices are government-set, they change infrequently
    (typically annually or when government announces adjustments).
    The data therefore reflects step changes rather than gradual trends.

AZN/USD rate context:
  Pre-2015: ~0.78 AZN/USD (fixed peg)
  2015-2016: two devaluations → ~1.55/USD then ~1.70/USD
  2017–2026: effectively pegged at 1.70 AZN/USD

Key price events:
  2015-12 / 2016-01: manat devaluations; government raised pump prices
    to reflect new exchange rate (prices roughly doubled in AZN terms)
  2021-2022: modest government price increases amid global oil rise
  2026: Hormuz crisis had limited direct impact due to regulated pricing;
    government kept prices stable at 1.150 AZN/L for gasoline

Currency: AZN (Azerbaijani Manat) per litre.

Sources:
  GlobalPetrolPrices.com/Azerbaijan (monthly; regulated market)
  SOCAR / CBA official announcements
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
# Azerbaijan official regulated pump prices (AZN/litre).
# regular = AI-95 (Benzin 95); premium = est. as regular + AZN 0.15;
# diesel = Dizel standard diesel.
# ALL ROWS ESTIMATED — GPP Jun 2026 gas (1.150) and diesel (1.100) confirmed.
# Prices are government-set; they change infrequently (reflected as flat periods).
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2026 — stable regulated prices; Hormuz crisis had limited direct impact
    ('2026-06-01', 1.150, 1.300, 1.100),  # ANCHOR — GPP confirmed; premium est.
    ('2026-01-01', 1.150, 1.300, 1.100),  # est — government kept prices flat
    # ── 2025 — stable; modest adjustment mid-year ─────────────────────────────
    ('2025-07-01', 1.130, 1.280, 1.080),  # est — minor government adjustment
    ('2025-01-01', 1.100, 1.250, 1.060),  # est
    # ── 2024 ──────────────────────────────────────────────────────────────────
    ('2024-01-01', 1.100, 1.250, 1.060),  # est — stable
    # ── 2023 ──────────────────────────────────────────────────────────────────
    ('2023-01-02', 1.090, 1.240, 1.040),  # est
    # ── 2022 — modest government increase amid global oil surge ───────────────
    ('2022-07-04', 1.080, 1.230, 1.030),  # est — government raised prices
    ('2022-01-03', 1.020, 1.170, 0.970),  # est — pre-adjustment
    # ── 2021 ──────────────────────────────────────────────────────────────────
    ('2021-01-04', 1.020, 1.170, 0.970),  # est — stable (COVID period)
    # ── 2020 — COVID; government maintained subsidised prices ─────────────────
    ('2020-01-06', 1.020, 1.170, 0.970),  # est — stable
    # ── 2019 ──────────────────────────────────────────────────────────────────
    ('2019-01-07', 1.000, 1.150, 0.950),  # est
    # ── 2018 ──────────────────────────────────────────────────────────────────
    ('2018-01-08', 0.980, 1.130, 0.930),  # est
    # ── 2017 — post-devaluation; prices adjusted upward ──────────────────────
    ('2017-01-09', 0.900, 1.050, 0.850),  # est — AZN re-pegged at 1.70/USD
    # ── 2016 — manat devaluations; prices raised in response ─────────────────
    ('2016-09-01', 0.900, 1.050, 0.850),  # est — post-devaluation adjustment
    ('2016-01-04', 0.500, 0.650, 0.470),  # est — pre-devaluation; old peg ~0.78/USD
]

# All rows estimated (yellow)
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('azerbaijan')
        print("Found existing Azerbaijan sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Azerbaijan sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='azerbaijan', rows=60, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Azerbaijan sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: AZN/litre. Government-regulated pump prices (change infrequently).')
    print('NOTE: premium (AI-98) estimated as regular + AZN 0.15 throughout.')
    print('NOTE: Jun 2026 gasoline (1.150) and diesel (1.100) confirmed from GPP.')
    print('NOTE: AZN pegged at 1.70/USD since 2017; prices very stable in AZN.')
    print('NOTE: Jan 2016 price reflects pre-devaluation (~0.78 AZN/USD) level.')
    print('Sources: GlobalPetrolPrices.com/Azerbaijan | SOCAR / CBA announcements')

if __name__ == '__main__':
    main()
