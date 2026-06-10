"""
add_cuba.py
Creates/overwrites the Cuba sheet in the Google Sheet.
Prices are government-regulated pump prices in Cuban Peso (CUP/litre).

Cuba fuel pricing structure:
  Cuba operates a fully state-planned economy. Fuel prices are set by
  the government (CUPET — Unión Cuba-Petróleo) and held constant until
  the next announced price adjustment. Cuba imports most fuel from
  Venezuela (under preferential agreements) and Russia.

  Currency history relevant to fuel pricing:
    Pre-January 2021: Cuba had two currencies — CUP (Cuban Peso) and
      CUC (Cuban Convertible Peso, ≈ 1 USD). Fuel was priced in CUC
      (≈ USD): ~1.05–1.20 CUC/L for "Especial" 90-octane petrol.
      At the official CUP rate (24 CUP = 1 CUC), pump prices in CUP
      were ~25–29 CUP/L, but the parallel market rate was far higher.
    January 2021: Monetary Unification (Tarea Ordenamiento). CUC was
      eliminated; all prices reset in CUP at a new official rate of
      24 CUP/USD. Fuel was initially priced at ~24–30 CUP/L.
    2022–2023: Economic deterioration, fuel shortages, and the informal
      CUP/USD rate collapsed from 24 to 200+ CUP/USD. Official pump
      prices remained around 25–30 CUP/L (heavily subsidised), but
      this was ~$0.10-0.15/L at the parallel rate — almost free.
    December 2023: Government announced a dramatic price increase, raising
      fuel prices ~6–10x. "Especial" 90-octane was raised to ~180 CUP/L;
      higher grades to 240–280 CUP/L. Diesel also raised significantly.
    2024–2026: Further incremental adjustments. As of June 2026, GPP
      reports 234.94 CUP/L for both gasoline and diesel (unified price),
      at $1.95/L — above the global average.

  NOTE: GPP tracks Cuba monthly with a single price for gasoline and
    diesel. Cuba may use a unified pump price across all grades/fuels.
    Pre-2024 history is included but represents a radically different
    pricing regime (heavily subsidised).

  Grades/notes:
    regular = Especial 90/95 octane (standard retail grade)
    premium = est. as regular + CUP 15 (separate grade if available)
    diesel  = confirmed at same price as gasoline per GPP (Jun 2026)

Currency: CUP (Cuban Peso) per litre.

Sources:
  GlobalPetrolPrices.com/Cuba (monthly; CUPET data)
  Reuters/AFP Cuba fuel pricing reports (Dec 2023 price liberalisation)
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
# Cuba government-regulated pump prices (CUP/litre).
# regular = Especial (90–95 oct); premium = est. regular + CUP 15;
# diesel = standard diesel (GPP confirms same price as gasoline Jun 2026).
# ALL ROWS ESTIMATED — GPP Jun 2026 gasoline & diesel (234.94) confirmed.
# Pre-Dec 2023 data reflects old heavily-subsidised regime (25–30 CUP/L);
# post-Dec 2023 data reflects new liberalised pricing (~180–280 CUP/L).
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2026 — post-liberalisation; Hormuz crisis effect limited (state prices) ─
    ('2026-06-01', 234.94, 249.94, 234.94),  # ANCHOR — GPP confirmed; premium est.
    ('2026-03-01', 234.94, 249.94, 234.94),  # est — government kept flat
    # ── 2025 — settled at post-2023-hike level ────────────────────────────────
    ('2025-12-01', 234.94, 249.94, 234.94),  # est — flat (government-set)
    ('2025-06-01', 230.00, 245.00, 230.00),  # est — minor adjustment
    ('2025-01-01', 225.00, 240.00, 225.00),  # est
    # ── 2024 — price liberalisation bedding in ────────────────────────────────
    ('2024-07-01', 215.00, 230.00, 215.00),  # est — further adjustment
    ('2024-01-01', 200.00, 215.00, 200.00),  # est — initial post-hike level
    # ── Dec 2023 — massive price increase (6–10x); "Especial" ~180 CUP/L ─────
    ('2023-12-01', 180.00, 280.00, 65.00),   # est — Dec 2023 hike; grades differ
    # ── Pre-Dec 2023 — old heavily-subsidised regime ──────────────────────────
    ('2023-06-01', 30.00, 35.00, 18.00),  # est — pre-hike subsidised price
    ('2023-01-02', 28.00, 33.00, 16.00),  # est
    ('2022-01-03', 28.00, 33.00, 16.00),  # est — subsidised; shortages common
    ('2021-01-04', 25.00, 30.00, 15.00),  # est — just after monetary unification
    # ── Pre-2021 — old CUC era (≈ USD pricing), converted to CUP at 24:1 ─────
    ('2020-01-06', 26.40, 28.80, 14.40),  # est — 1.10 CUC × 24 CUP/CUC
    ('2018-01-08', 26.40, 28.80, 14.40),  # est — price rarely changed in CUC era
    ('2016-01-04', 25.20, 27.60, 13.20),  # est — ~1.05 CUC/L × 24
]

# All rows estimated (yellow)
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('cuba')
        print("Found existing Cuba sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Cuba sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='cuba', rows=60, cols=6)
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

    print(f'\n✅ Cuba sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: CUP/litre. Government-regulated CUPET pump prices.')
    print('NOTE: Pre-Dec 2023 prices reflect old subsidised regime (~25–30 CUP/L).')
    print('NOTE: Dec 2023 saw a ~6–10x price increase (liberalisation); ~200–280 CUP/L.')
    print('NOTE: Jun 2026 gasoline and diesel both 234.94 CUP/L (GPP confirmed unified price).')
    print('NOTE: premium estimated as regular + CUP 15; Cuba may not always offer RON 98.')
    print('Sources: GlobalPetrolPrices.com/Cuba | Reuters/AFP Cuba fuel reports (Dec 2023)')

if __name__ == '__main__':
    main()
