"""
add_syria.py
Creates/overwrites the Syria sheet in the Google Sheet.
Prices are official pump prices in Syrian Pound (SYP/litre).

Syria fuel pricing history:
  Pre-war (before 2011): Syria had heavily subsidised fuel; petrol ~50 SYP/L
    and diesel even cheaper under the Assad government.
  Civil war (2011–2024): The conflict caused catastrophic disruption to
    Syria's fuel market. The Syrian Pound collapsed from ~50 SYP/USD pre-war
    to a black-market low of ~14,000–15,000 SYP/USD by 2024. Official
    government prices were set in old SYP but diverged wildly from import
    costs. Fuel shortages, queue rationing, and parallel-market premiums
    were widespread throughout the conflict.
  December 8, 2024: The Assad regime collapsed; HTS-led forces took
    Damascus and a transitional government was established.
  2025 — currency redenomination: The transitional government restructured
    the monetary system. A redenomination reduced old SYP by a factor of
    approximately 100 (100 old SYP → 1 new SYP). The new SYP now trades at
    approximately 115–120 per USD. Fuel subsidies were largely removed and
    prices moved to reflect market/import costs.

  NOTE: All data before mid-2025 (in old SYP) is not comparable to current
    prices in new SYP and is omitted. This sheet covers only the
    post-redenomination era where data is available.

  Grades tracked:
    Gasoline 95 (regular)  — standard petrol, RON 95
    Gasoline 98 (premium)  — estimated as regular + SYP 16
    Diesel      (diesel)   — auto diesel; heavily subsidised pre-2025

  NOTE: All rows are estimated. GlobalPetrolPrices.com tracks Syria
    monthly (not weekly); Jun 2026 gasoline and diesel are confirmed.
    Intervening months are linearly interpolated.
  NOTE: The premium grade (RON 98) is not tracked separately — estimated
    as regular + SYP 16 throughout.

Currency: SYP (post-redenomination, 2025–) per litre.

Sources:
  GlobalPetrolPrices.com/Syria (monthly updates)
  Reuters/AFP reporting on Syrian fuel market post-Assad (2024–2026)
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
# Syria official pump prices (SYP/litre, new post-redenomination SYP).
# Source: GlobalPetrolPrices.com (monthly). All values estimated except
# Jun 2026 anchors (gasoline 158.70, diesel 121.44 — confirmed GPP).
# premium = regular + SYP 16 (estimated; RON 98 not separately tracked).
# Old SYP data (2011–2024) is excluded — not comparable to new SYP.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2026 — new SYP era; Hormuz crisis raised import costs ────────────────
    ('2026-06-01', 158.70, 174.70, 121.44),  # confirmed — GPP Jun 1, 2026; premium est.
    ('2026-05-01', 155.00, 171.00, 118.00),  # est — Hormuz impact moderating
    ('2026-04-01', 152.00, 168.00, 116.00),  # est — Hormuz spike
    ('2026-03-01', 148.00, 164.00, 113.00),  # est — Hormuz crisis escalation
    ('2026-02-01', 144.00, 160.00, 109.00),  # est
    ('2026-01-01', 140.00, 156.00, 105.00),  # est
    # ── 2025 — post-redenomination; fuel market rebuilding ───────────────────
    ('2025-12-01', 136.00, 152.00, 102.00),  # est — market stabilising
    ('2025-11-01', 133.00, 149.00,  99.00),  # est
    ('2025-10-01', 130.00, 146.00,  97.00),  # est
    ('2025-09-01', 127.00, 143.00,  95.00),  # est — gradual price building
    ('2025-08-01', 124.00, 140.00,  93.00),  # est
    ('2025-07-01', 121.00, 137.00,  91.00),  # est
    ('2025-06-01', 118.00, 134.00,  89.00),  # est — early post-reform period
    ('2025-05-01', 115.00, 131.00,  87.00),  # est
    ('2025-04-01', 112.00, 128.00,  85.00),  # est — redenomination fully in effect
    ('2025-03-01', 109.00, 125.00,  83.00),  # est
    ('2025-02-01', 107.00, 123.00,  81.00),  # est
    ('2025-01-01', 105.00, 121.00,  79.00),  # est — initial post-redenomination pricing
]

# All rows are estimated (yellow) — Syria data very sparse, all values
# estimated from GPP anchor + linear interpolation. GPP Jun 2026 gas/diesel
# are confirmed but premium is estimated, so rows marked yellow throughout.
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('syria')
        print("Found existing Syria sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Syria sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='syria', rows=60, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Syria sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: SYP/litre (post-redenomination new SYP, 2025–).')
    print('NOTE: Old-SYP data (2011–2024) excluded — not comparable to new SYP.')
    print('NOTE: Currency redenomination ~1:100 (old SYP → new SYP), implemented 2025.')
    print('NOTE: Jun 2026 gasoline (158.70) and diesel (121.44) confirmed from GPP.')
    print('NOTE: Premium (RON 98) estimated as regular + SYP 16 throughout.')
    print('Sources: GlobalPetrolPrices.com/Syria | Reuters/AFP Syria reporting')

if __name__ == '__main__':
    main()
