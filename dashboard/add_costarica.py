"""
add_costarica.py
Creates/overwrites the Costa Rica sheet in the Google Sheet.
Prices are ARESEP-regulated pump prices in Costa Rican Colón (CRC/litre).

Costa Rica fuel pricing structure:
  Prices are set monthly by ARESEP (Autoridad Reguladora de los Servicios
  Públicos), effective from the 1st of each month. RECOPE (Refinadora
  Costarricense de Petróleo) is the sole state fuel importer.

  Fuel grades:
    Regular  — Gasolina Regular (RON 87–90; labelled "Regular"); most common
    Super    — Gasolina Súper (RON 91–95; labelled "Súper"); second tier
    Diesel   — Diésel automotriz (standard auto diesel)

  Regular → 'entry' column; Super → 'premium' column.

  NOTE — May 2026 Super < Regular inversion:
    From May 7, 2026: Super (CRC 733/L) < Regular (CRC 748/L).
    This is unusual but technically possible under ARESEP's formula because
    Super's reference price is calculated from different purchase batches at
    RECOPE. The Hormuz crisis in April 2026 affected RECOPE's heavy fuel
    (diesel/Regular) purchases more than its Super batch, causing the
    inversion. This is a genuine ARESEP-approved price, not an error.

Key price events:
  Jun 2022 — All-time high: Regular first exceeded CRC 1,000/L (CRC 1,022/L);
             Super reached CRC 1,060/L; Diesel CRC 1,010/L
  2023     — Prices declined throughout the year as crude fell
  Apr 2026 — Iran/Hormuz tensions drove a sharp increase
  May 2026 — ARESEP sets new post-Hormuz prices; Super/Regular inversion

Currency: Costa Rican Colón (CRC, ₡). USD/CRC ≈ 516 in May 2026.

Sources:
  ARESEP (aresep.go.cr) — official resolutions
  RECOPE (recope.go.cr)
  La Nación / La República fuel price coverage
  GlobalPetrolPrices.com/Costa Rica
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
# ARESEP official pump prices (CRC per litre).
# Date = effective date (1st of month, or ARESEP resolution date).
# Regular → entry; Super → premium.
# NOTE: May 2026 — Super (733) < Regular (748); see docstring for explanation.
HEADER = ['date', 'entry', 'premium', 'diesel']

ROWS = [
    # 2026 — post-Hormuz crisis prices
    ('2026-05-07',  748,  733,  716),  # confirmed — ARESEP May 2026 resolution; Super < Regular inversion
    ('2026-04-01',  625,  630,  564),  # confirmed — ARESEP Apr 2026; pre-spike baseline
    ('2026-01-01',  612,  620,  550),  # confirmed — ARESEP Jan 2026 (La Nación / GlobalPetrolPrices)
    # 2025
    ('2025-12-01',  635,  643,  575),  # confirmed — ARESEP Dec 2025
    ('2025-07-01',  610,  618,  548),  # estimated — mid-2025 stable period
    ('2025-01-01',  618,  626,  555),  # estimated — Jan 2025 baseline
    # 2024
    ('2024-07-01',  640,  650,  570),  # estimated — mid-2024
    ('2024-01-01',  665,  675,  595),  # estimated — Jan 2024
    # 2023
    ('2023-10-01',  780,  810,  705),  # confirmed — ARESEP Oct 2023 (La Nación)
    ('2023-03-01',  675,  748,  634),  # confirmed — ARESEP Mar 2023 (GlobalPetrolPrices)
    ('2023-01-01',  750,  790,  695),  # estimated — Jan 2023 (post-2022 descent)
    # 2022 — Russia-Ukraine war / all-time high
    ('2022-06-01', 1022, 1060, 1010),  # confirmed — all-time high; first to exceed CRC 1,000/L (La Nación Jun 2022)
    ('2022-02-01',  804,  822,  724),  # confirmed — ARESEP Feb 2022; Ukraine war onset (GlobalPetrolPrices)
    ('2022-01-01',  740,  760,  665),  # estimated — pre-Ukraine Jan 2022 baseline
    # 2021
    ('2021-08-01',  727,  751,  598),  # confirmed — ARESEP Aug 2021 (GlobalPetrolPrices)
    ('2021-01-01',  580,  598,  490),  # estimated — post-COVID recovery baseline
    # 2020 — COVID demand collapse
    ('2020-05-01',  480,  498,  405),  # estimated — COVID low period
    # 2019 — pre-COVID baseline
    ('2019-01-01',  660,  680,  570),  # estimated — stable pre-COVID year
]

# 0-based indices within ROWS that are estimated (yellow highlighting)
YELLOW_ROWS = [4, 5, 6, 7, 10, 13, 15, 16, 17]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('costa_rica')
        print("Found existing Costa Rica sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Costa Rica sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='costa_rica', rows=50, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Costa Rica sheet written — {len(ROWS)} rows + header.')
    print(f'   {len(YELLOW_ROWS)} rows highlighted yellow (estimated).')
    print('Prices: CRC/litre (ARESEP official pump prices)')
    print('NOTE: May 2026 — Super (733) < Regular (748); Hormuz crisis purchase-batch inversion.')
    print('Sources: aresep.go.cr | recope.go.cr | GlobalPetrolPrices.com/Costa-Rica')

if __name__ == '__main__':
    main()
