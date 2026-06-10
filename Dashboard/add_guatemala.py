"""
add_guatemala.py
Creates/overwrites the Guatemala sheet in the Google Sheet.
Prices are GTQ (Guatemalan Quetzal) per litre at the pump,
Guatemala City reference, sourced from MEM weekly reports.

Guatemala fuel pricing structure:
  Guatemala has a deregulated fuel market. The Ministerio de Energía y
  Minas (MEM) publishes a weekly reference price table every Thursday for
  all 22 departmental capitals; Guatemala City is used as the national
  reference. Prices float freely with international crude/product markets.

  Fuel grades available:
    Regular  — Gasolina Regular (approx. RON 87–90; most widely sold)
    Superior — Gasolina Superior / Super (approx. RON 91–95; premium)
    Diesel   — Diésel automotriz (standard auto diesel)

  MEM source prices are published in GTQ per US gallon.
  Conversion used: 1 US gallon = 3.785415 litres.

  April 2026 subsidy:
    On April 28, 2026 the Guatemalan government introduced a temporary fuel
    subsidy: GTQ 5/gallon (≈ GTQ 1.32/L) on gasoline and GTQ 8/gallon
    (≈ GTQ 2.11/L) on diesel. The MEM reference table from this date forward
    reflects the subsidised consumer price. Rows before April 28, 2026 are
    pre-subsidy market prices.

Key price events:
  May 2022 — Russia-Ukraine war spike: gasoline peaked at GTQ 11.42/L
  Apr 2026 — Iran/Hormuz crisis: diesel peaked at GTQ 11.82/L on Apr 6
  Apr 28, 2026 — Fuel subsidy introduced; prices fell sharply

Currency: Guatemalan Quetzal (GTQ). USD/GTQ ≈ 7.61 in May 2026.

Sources:
  MEM weekly reference price reports: mem.gob.gt/precios-combustible-nacionales/
  GlobalPetrolPrices.com Guatemala
  Prensa Libre / Guatemala.com fuel price coverage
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
# Guatemala City MEM reference prices, GTQ per litre (converted from GTQ/gallon)
# Date = week effective date (MEM publishes every Thursday)
# Subsidy applies from 2026-04-28 onwards
HEADER = ['date', 'entry', 'premium', 'diesel']

ROWS = [
    # 2026 — subsidised prices from Apr 28 (GTQ 5/gal gasoline, GTQ 8/gal diesel)
    ('2026-05-26', 9.60, 9.87, 8.79),   # confirmed — MEM ref table May 26–Jun 1 (36.35/37.35/33.26 GTQ/gal, subsidised)
    ('2026-04-28', 9.86, 10.13, 8.96),  # confirmed — subsidy launch day; MEM Apr 28 table
    # Pre-subsidy 2026 (market prices)
    ('2026-04-06', 10.90, 11.18, 11.82), # confirmed — diesel all-time high; GlobalPetrolPrices Apr 6
    ('2026-01-06', 9.40, 9.67, 9.10),   # estimated — pre-surge Jan 2026 baseline; MEM Jan 6 trend
    # 2025
    ('2025-07-07', 9.15, 9.42, 8.85),   # estimated — mid-2025 stable period
    ('2025-01-06', 9.25, 9.52, 8.95),   # estimated — Jan 2025 baseline
    # 2024
    ('2024-07-01', 8.80, 9.07, 8.50),   # estimated — mid-2024
    ('2024-01-01', 8.60, 8.87, 8.30),   # estimated — Jan 2024 baseline
    # 2023
    ('2023-07-03', 8.90, 9.17, 8.60),   # estimated — mid-2023
    ('2023-01-02', 9.10, 9.37, 8.80),   # estimated — Jan 2023 (post-2022 spike descent)
    # 2022 — Russia-Ukraine war spike
    ('2022-05-23', 11.42, 11.75, 11.20), # confirmed — gasoline all-time high; GlobalPetrolPrices
    ('2022-01-03', 8.20, 8.47, 7.90),   # estimated — pre-Ukraine Jan 2022
    # 2021
    ('2021-01-04', 5.70, 5.97, 5.40),   # estimated — post-COVID recovery
    # 2020 — COVID demand crash
    ('2020-05-11', 4.74, 5.01, 4.44),   # confirmed — gasoline all-time low; GlobalPetrolPrices
    # 2019 — pre-COVID baseline
    ('2019-01-07', 7.20, 7.47, 6.90),   # estimated — stable pre-COVID year
]

# 0-based indices within ROWS that are estimated (yellow highlighting)
YELLOW_ROWS = [3, 4, 5, 6, 7, 8, 9, 11, 12, 14]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('guatemala')
        print("Found existing Guatemala sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Guatemala sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='guatemala', rows=50, cols=6)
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

    print(f'\n✅ Guatemala sheet written — {len(ROWS)} rows + header.')
    print(f'   {len(YELLOW_ROWS)} rows highlighted yellow (estimated).')
    print('Prices: GTQ/litre (Guatemala City MEM reference)')
    print('Sources: mem.gob.gt | GlobalPetrolPrices.com/Guatemala')

if __name__ == '__main__':
    main()
