"""
add_northmacedonia.py
Creates/overwrites the North Macedonia sheet in the Google Sheet.
Prices are national average pump prices in Macedonian Denar (MKD/litre).

North Macedonia fuel pricing:
  North Macedonia (formerly "FYR Macedonia") uses the Macedonian Denar
  (MKD). The National Bank maintains a de facto peg of approximately
  61.5 MKD per EUR (stable since 1995). North Macedonia is an EU candidate.

  Fuel prices are regulated by the Energy Regulatory Commission (ERC),
  which sets maximum pump prices bi-weekly based on international oil
  prices and the MKD/USD exchange rate.

  Grades tracked:
    Euro 95 (A-95) — standard petrol → 'regular'
    Euro 98 (A-98) — premium; est. as regular + MKD 5 → 'premium'
    Diesel         → 'diesel'

  NOTE: All rows estimated. GPP data for North Macedonia is not clearly
    accessible in MKD. Prices estimated from regional comparison:
    Bosnia (BAM 2.99 = €1.53/L), Montenegro (€1.65/L), Serbia (RSD 196 ≈ €1.68/L).
    North Macedonia is estimated at ~95-100 MKD/L (≈€1.54-1.63/L).

Currency: MKD (Macedonian Denar) per litre; ~61.5 MKD/EUR (de facto peg).

Sources:
  GlobalPetrolPrices.com/North-Macedonia (limited MKD data)
  Energy Regulatory Commission (ERC), North Macedonia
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
    # ── 2026 — Hormuz crisis; estimated from regional Balkan patterns ─────────
    ('2026-06-01', 98, 103, 100),  # est — ~€1.59/L at 61.5 MKD/EUR
    ('2026-03-01', 90, 95, 93),   # est — Hormuz building
    ('2026-01-01', 85, 90, 87),   # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-06-01', 85, 90, 87),   # est
    ('2025-01-06', 84, 89, 86),   # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 85, 90, 87),   # est
    ('2024-01-08', 88, 93, 90),   # est
    ('2023-07-03', 90, 95, 92),   # est
    ('2023-01-02', 94, 99, 97),   # est
    ('2022-07-04', 118, 123, 121),  # est — Ukraine war peak
    ('2022-01-03',  84,  89,  86),  # est — pre-Ukraine
    ('2021-01-04',  65,  70,  67),  # est — COVID recovery
    ('2020-05-04',  52,  57,  53),  # est — COVID low
    ('2020-01-06',  72,  77,  74),  # est
    ('2019-01-07',  72,  77,  74),  # est
    ('2018-10-01',  82,  87,  84),  # est — 2018 oil spike
    ('2018-01-08',  66,  71,  68),  # est
    ('2017-01-09',  62,  67,  64),  # est
    ('2016-01-04',  60,  65,  62),  # est — post-oil-crash; MKD ~61.5/EUR throughout
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('north_macedonia')
        print("Found existing North Macedonia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new North Macedonia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='north_macedonia', rows=60, cols=6)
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

    print(f'\n✅ North Macedonia sheet written — {len(ROWS)} rows + header.')
    print('Prices: MKD/litre. ERC bi-weekly maximum pump price.')
    print('NOTE: All values estimated — GPP MKD data not accessible.')
    print('NOTE: premium (A-98) estimated as regular + MKD 5 throughout.')
    print('NOTE: MKD pegged to EUR at ~61.5 MKD/EUR throughout (de facto).')
    print('Sources: GlobalPetrolPrices.com/North-Macedonia | ERC North Macedonia')

if __name__ == '__main__':
    main()
