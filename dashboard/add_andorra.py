"""
add_andorra.py
Creates/overwrites the Andorra sheet in the Google Sheet.
Prices are pump prices in Euro (EUR/litre).

Andorra fuel pricing:
  Andorra is a micro-state between France and Spain. It uses the Euro
  but is NOT an EU member and is outside the EU single market for goods.
  Andorra levies its own indirect tax (IGI) at only 4.5% — versus France's
  20% VAT and Spain's 21% — resulting in consistently lower fuel prices.

  Andorra is famous for cross-border fuel tourism from southern France and
  northeastern Spain. Prices are set by fuel retailers within a very
  competitive market (few stations serving a well-defined population).

  Andorra is NOT covered by the EC Weekly Oil Bulletin.
  GlobalPetrolPrices.com tracks Andorra weekly.

Key price events:
  2020-10-26: Gas all-time low EUR 0.98/L (COVID)
  2022-06-20: Gas all-time high EUR 1.84/L (Ukraine war)
  2026-06-01: Gas EUR 1.59/L (Hormuz crisis; higher than usual)
    Andorra's price advantage vs France/Spain narrowed during Hormuz.

  Grades tracked:
    Super 95 (E5/E10) → 'regular'
    Super 98 (E5)     → premium; est. as regular + EUR 0.08 → 'premium'
    Gasoil (Diesel)   → 'diesel' (est. as regular + EUR 0.05)

Currency: EUR per litre.

Sources:
  GlobalPetrolPrices.com/Andorra (weekly from Jun 2016)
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
    # ── Jun 2026 — Hormuz effect; less cheap than usual vs France/Spain ───────
    ('2026-06-01', 1.590, 1.670, 1.640),  # ANCHOR — GPP confirmed gas; diesel & premium est.
    ('2026-03-01', 1.500, 1.580, 1.545),  # est — Hormuz building
    ('2026-01-01', 1.340, 1.420, 1.380),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-06-02', 1.310, 1.390, 1.350),  # est — avg ~1.27 suggests lower 2025
    ('2025-01-06', 1.290, 1.370, 1.330),  # est
    # ── Historical ────────────────────────────────────────────────────────────
    ('2024-07-01', 1.250, 1.330, 1.290),  # est
    ('2024-01-08', 1.270, 1.350, 1.310),  # est
    ('2023-07-03', 1.320, 1.400, 1.360),  # est
    ('2023-01-02', 1.390, 1.470, 1.430),  # est
    ('2022-06-20', 1.840, 1.920, 1.880),  # ANCHOR — gas all-time high (GPP)
    ('2022-01-03', 1.290, 1.370, 1.330),  # est
    ('2021-01-04', 1.070, 1.150, 1.100),  # est
    ('2020-10-26', 0.980, 1.060, 1.010),  # ANCHOR — gas all-time low (GPP); diesel & premium est.
    ('2020-01-06', 1.130, 1.210, 1.160),  # est
    ('2019-01-07', 1.090, 1.170, 1.120),  # est
    ('2018-10-01', 1.240, 1.320, 1.270),  # est — 2018 oil spike; avg 1.27 is weighted lower
    ('2018-01-08', 1.050, 1.130, 1.080),  # est
    ('2017-01-09', 0.990, 1.070, 1.020),  # est
    ('2016-06-20', 0.940, 1.020, 0.970),  # est — data start; oil crash era
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('andorra')
        print("Found existing Andorra sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Andorra sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='andorra', rows=40, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1); time.sleep(wait)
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

    print(f'\n✅ Andorra sheet written — {len(ROWS)} rows + header.')
    print('Prices: EUR/litre. Andorra (low-tax; 4.5% IGI vs France 20% VAT).')
    print('NOTE: Gas ATH EUR 1.84 (Jun 2022); gas all-time low EUR 0.98 (Oct 2020).')
    print('NOTE: Jun 2026 gas (1.59) confirmed GPP; diesel & premium estimated.')
    print('Sources: GlobalPetrolPrices.com/Andorra (weekly from Jun 2016)')

if __name__ == '__main__':
    main()
