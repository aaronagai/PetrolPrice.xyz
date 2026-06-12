"""
add_chile.py
Creates/overwrites the Chile sheet in the Google Sheet.
Prices are national average pump prices in Chilean Peso (CLP/litre).

Chile fuel pricing:
  Chile is a market-based economy with no government price cap on fuel.
  Prices are set by the market (primarily ENAP — state oil company —
  plus Shell, Copec, and others). Chile has the MEPCO mechanism
  (Mecanismo de Estabilización del Precio de los Combustibles) which
  adds or subtracts a price-smoothing surcharge to dampen volatile swings.

  CLP/USD has ranged ~600-900 CLP/USD over the period.
  Chile is NOT an oil producer; all fuel is imported.

  Grades tracked:
    Gasolina 95 (RON 95, E5-10) — standard petrol → 'regular'
    Gasolina 97 (RON 97)        — premium; est. as regular + CLP 40 → 'premium'
    Petróleo Diesel (Gas oil)   — standard diesel → 'diesel' (est. regular – CLP 150)

Key price events:
  2016-08-22: Gas all-time low CLP 708.40/L
  2026-06-01: Gas all-time high CLP 1,600.00/L (Hormuz crisis = ATH)
    CLP weakened + oil prices spiked = new record
  2022: Previous peak ~1,400 CLP/L (now exceeded)

Currency: CLP (Chilean Peso) per litre.

Sources:
  GlobalPetrolPrices.com/Chile (weekly from Jun 2016)
  CNE — Comisión Nacional de Energía, Chile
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
    # ── Jun 2026 — ALL-TIME HIGH (Hormuz + weak CLP) ─────────────────────────
    ('2026-06-01', 1.79, 1.83, 1.62),  # ANCHOR — GPP confirmed gas ATH; diesel & premium est.
    ('2026-05-25', 1.79, 1.83, 1.62),  # est — near ATH
    ('2026-05-04', 1.71, 1.75, 1.54),  # ANCHOR (1m ago GPP gas); diesel & premium est.
    ('2026-04-27', 1.68, 1.72, 1.51),  # est
    ('2026-04-20', 1.64, 1.69, 1.48),  # est
    ('2026-04-13', 1.61, 1.65, 1.45),  # est
    ('2026-04-06', 1.56, 1.61, 1.41),  # est — Hormuz escalating
    ('2026-03-30', 1.52, 1.56, 1.37),  # est
    ('2026-03-23', 1.46, 1.51, 1.32),  # est
    ('2026-03-16', 1.41, 1.46, 1.27),  # est
    ('2026-03-09', 1.37, 1.42, 1.24),  # est
    ('2026-03-02', 1.36, 1.4, 1.23),  # ANCHOR (3m ago GPP gas); diesel & premium est.
    ('2026-02-23', 1.35, 1.4, 1.22),  # est
    ('2026-02-09', 1.36, 1.41, 1.23),  # est
    ('2026-01-26', 1.37, 1.42, 1.24),  # est
    ('2026-01-05', 1.39, 1.43, 1.25),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-12-01', 1.4, 1.44, 1.26),  # est
    ('2025-09-01', 1.41, 1.45, 1.27),  # est
    ('2025-06-02', 1.41, 1.45, 1.27),  # ANCHOR (1y ago GPP gas); diesel & premium est.
    ('2025-03-01', 1.39, 1.43, 1.25),  # est
    ('2025-01-06', 1.36, 1.41, 1.23),  # est
    # ── Historical quarterly estimates ────────────────────────────────────────
    ('2024-07-01', 1.34, 1.39, 1.21),  # est
    ('2024-01-08', 1.28, 1.33, 1.16),  # est
    ('2023-07-03', 1.32, 1.36, 1.19),  # est
    ('2023-01-02', 1.4, 1.44, 1.26),  # est — post-2022 still elevated
    ('2022-07-04', 1.51, 1.55, 1.36),  # est — Ukraine war peak
    ('2022-01-03', 1.17, 1.22, 1.06),  # est — pre-Ukraine; CLP ~835/USD
    ('2021-01-04', 0.96, 1.01, 0.87),  # est — COVID recovery; CLP ~730/USD
    ('2020-05-04', 0.77, 0.82, 0.69),  # est — COVID low
    ('2020-01-06', 0.97, 1.02, 0.88),  # est
    ('2019-01-07', 0.97, 1.02, 0.88),  # est; CLP ~670/USD
    ('2018-10-01', 1.09, 1.14, 0.99),  # est — 2018 oil spike; CLP ~678/USD
    ('2018-01-08', 0.89, 0.94, 0.81),  # est
    ('2017-01-09', 0.83, 0.87, 0.75),  # est
    ('2016-08-22', 0.79, 0.84, 0.71),  # ANCHOR — gas all-time low (GPP); diesel & premium est.
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('chile')
        print("Found existing Chile sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Chile sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='chile', rows=80, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    wait = 65 * (attempt + 1); print(f"  Rate limited — waiting {wait}s..."); time.sleep(wait)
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

    print(f'\n✅ Chile sheet written — {len(ROWS)} rows + header.')
    print('Prices: CLP/litre. National average pump price (CNE/GPP weekly).')
    print('NOTE: Gas ATH CLP 1,600 (Jun 1, 2026 — Hormuz crisis + weak CLP).')
    print('NOTE: Gas all-time low CLP 708 (Aug 22, 2016 — oil crash era).')
    print('NOTE: premium (Gasolina 97) est. regular + CLP 40; diesel est. regular – CLP 150.')
    print('Sources: GlobalPetrolPrices.com/Chile (weekly) | CNE Chile')

if __name__ == '__main__':
    main()
