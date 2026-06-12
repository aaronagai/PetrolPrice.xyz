"""
add_belarus.py
Creates/overwrites the Belarus sheet in the Google Sheet.
Prices are government-regulated pump prices in New Belarusian Ruble (BYN/litre).

Belarus fuel pricing:
  Belarus uses the New Belarusian Ruble (BYN), introduced in July 2016
  as a redenomination of the old BYR at 10,000 old BYR = 1 new BYN.
  The BYN floats but has been relatively managed by the NBRB.
  BYN/USD ≈ 2.75 in June 2026 (2.67 BYN at $0.97/L).

  Fuel prices are set by the government (Belarusian Oil Trade House /
  government committees). Prices change infrequently; GPP describes
  Belarus as showing "a long flat line" indicating fixed pricing.
  Belarus is a significant oil refining country (Mazyr and Novopolotsk
  refineries process Russian crude). Despite Western sanctions, Belarus
  has maintained domestic fuel supply via Russia.

  The Hormuz crisis (Feb 28, 2026) pushed prices to new highs (ATH
  on April 6, 2026 at BYN 2.67/L), which the government then held flat.

  Grades tracked:
    AI-95 (RON 95) — standard petrol → 'regular'
    AI-98 (RON 98) — premium; est. as regular + BYN 0.08 → 'premium'
    Diesel (ДТ)    → 'diesel' (est. as regular + BYN 0.03)

  NOTE: All rows estimated. Confirmed GPP anchors:
    Jun 2016: min 1.19 BYN/L; Apr 6 2026: ATH 2.67 BYN/L; 1y ago: 2.60;
    current Jun 2026: 2.67 BYN/L (= ATH, unchanged since Apr 2026).

Currency: BYN (New Belarusian Ruble) per litre.

Sources:
  GlobalPetrolPrices.com/Belarus (weekly; government-fixed pricing)
  Belarusian Oil Trade House / NBRB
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
    # ── 2026 — flat at ATH since Apr 6, 2026 ─────────────────────────────────
    ('2026-06-01', 2.670, 2.750, 2.700),  # ANCHOR — GPP confirmed gas (= ATH); diesel & premium est.
    ('2026-05-01', 2.670, 2.750, 2.700),  # est — flat at ATH
    ('2026-04-06', 2.670, 2.750, 2.700),  # ANCHOR — gas all-time high set (GPP)
    ('2026-03-01', 2.650, 2.730, 2.680),  # est — pre-ATH
    ('2026-01-01', 2.620, 2.700, 2.650),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 2.610, 2.690, 2.640),  # est
    ('2025-09-01', 2.605, 2.685, 2.635),  # est
    ('2025-06-02', 2.600, 2.680, 2.630),  # ANCHOR (1y ago GPP gas); diesel & premium est.
    ('2025-03-01', 2.600, 2.680, 2.630),  # est — flat
    ('2025-01-06', 2.600, 2.680, 2.630),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 2.580, 2.660, 2.610),  # est
    ('2024-01-08', 2.550, 2.630, 2.580),  # est
    ('2023-07-03', 2.520, 2.600, 2.550),  # est
    ('2023-01-02', 2.490, 2.570, 2.520),  # est
    ('2022-07-04', 2.450, 2.530, 2.480),  # est — Ukraine war / sanctions period; price raised
    ('2022-01-03', 2.250, 2.330, 2.280),  # est — pre-sanctions level
    ('2021-01-04', 2.000, 2.080, 2.030),  # est — COVID recovery
    ('2020-01-06', 1.820, 1.900, 1.850),  # est — pre-COVID
    ('2019-01-07', 1.700, 1.780, 1.730),  # est
    ('2018-01-08', 1.600, 1.680, 1.630),  # est
    ('2017-01-09', 1.400, 1.480, 1.430),  # est — post-redenomination
    ('2016-06-20', 1.190, 1.270, 1.220),  # ANCHOR — gas all-time low (GPP, Jun 2016 data start)
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('belarus')
        print("Found existing Belarus sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Belarus sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='belarus', rows=60, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1)
                    print(f"  Rate limited — waiting {wait}s...")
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

    print(f'\n✅ Belarus sheet written — {len(ROWS)} rows + header.')
    print('Prices: BYN/litre. Government-regulated pump price.')
    print('NOTE: BYN = New Belarusian Ruble (redenominated 2016; 10,000 old BYR = 1 BYN).')
    print('NOTE: Gas ATH BYN 2.67 (set Apr 6 2026; unchanged through Jun 2026).')
    print('NOTE: Gas all-time low BYN 1.19 (Jun 2016 — immediately post-redenomination).')
    print('NOTE: premium (AI-98) estimated as regular + BYN 0.08 throughout.')
    print('Sources: GlobalPetrolPrices.com/Belarus (weekly; government-fixed pricing)')

if __name__ == '__main__':
    main()
