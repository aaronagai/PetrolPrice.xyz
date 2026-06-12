"""
add_indonesia.py
Creates/overwrites the Indonesia sheet in the Google Sheet.
Multi-city Pertamina retail pump prices (IDR/litre).

Cities selected for geographic spread across Indonesia's main islands:
  Jakarta    — DKI Jakarta province; entry grade carries city tax (IDR 10,000)
  Surabaya   — East Java; baseline Java/Bali pricing tier
  Denpasar   — Bali; same Java/Bali tier, high tourist relevance
  Medan      — North Sumatra; mid-range outer island tier
  Pekanbaru  — Riau; consistently highest-priced city in this dataset
  Makassar   — South Sulawesi; Eastern Indonesia / Sulawesi tier
  Palembang  — South Sumatra; Sumatra tier (same as Medan/Makassar band)

Pricing structure:
  Pertalite (entry/RON90) — subsidised; fixed at IDR 10,000 DKI Jakarta,
                             IDR 7,650 elsewhere since Sep 2022
  Pertamax (regular/RON92) — market-linked; reviewed monthly by Pertamina
  Pertamax Green (premium/RON95) — Pertamax Turbo replacement from 2024
  Dexlite (diesel) — market-linked diesel
  Pertamina Dex (diesel_plus) — premium diesel

Sources: pertamina.com, cnbcindonesia.com, finance.detik.com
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

# ── Data (latest first) ──────────────────────────────────────────────
# Prices: IDR/litre
HEADER = ['date', 'city', 'entry', 'regular', 'premium', 'diesel', 'diesel_plus']

ROWS = [
    # 2026-06-01 — Pertamina June revision
    ('2026-06-01', 'Jakarta',   10000.0, 12300.0, 13100.0, 14200.0, 14500.0),
    ('2026-06-01', 'Surabaya',   7650.0, 12300.0, 13100.0, 14200.0, 14500.0),
    ('2026-06-01', 'Denpasar',   7650.0, 12300.0, 13100.0, 14200.0, 14500.0),
    ('2026-06-01', 'Medan',      7650.0, 12600.0, 13350.0, 14500.0, 14800.0),
    ('2026-06-01', 'Pekanbaru',  7650.0, 12900.0, 13650.0, 14800.0, 15100.0),
    ('2026-06-01', 'Makassar',   7650.0, 12600.0, 13350.0, 14500.0, 14800.0),
    ('2026-06-01', 'Palembang',  7650.0, 12600.0, 13350.0, 14500.0, 14800.0),
    # 2026-05-04 — Pertamina May revision (Hormuz crisis surge)
    ('2026-05-04', 'Jakarta',   10000.0, 12300.0, 19900.0, 26000.0, 27900.0),
    ('2026-05-04', 'Surabaya',   7650.0, 12300.0, 19900.0, 26000.0, 27900.0),
    ('2026-05-04', 'Denpasar',   7650.0, 12300.0, 19900.0, 26000.0, 27900.0),
    ('2026-05-04', 'Medan',      7650.0, 12600.0, 20150.0, 26300.0, 28200.0),
    ('2026-05-04', 'Pekanbaru',  7650.0, 12900.0, 20450.0, 26600.0, 28500.0),
    ('2026-05-04', 'Makassar',   7650.0, 12600.0, 20150.0, 26300.0, 28200.0),
    ('2026-05-04', 'Palembang',  7650.0, 12600.0, 20150.0, 26300.0, 28200.0),
    # 2026-04-18 — mid-April Pertamina revision
    ('2026-04-18', 'Jakarta',   10000.0, 12300.0, 19400.0, 23600.0, 23900.0),
    ('2026-04-18', 'Surabaya',   7650.0, 12300.0, 19400.0, 23600.0, 23900.0),
    ('2026-04-18', 'Denpasar',   7650.0, 12300.0, 19400.0, 23600.0, 23900.0),
    ('2026-04-18', 'Medan',      7650.0, 12600.0, 19700.0, 23900.0, 24200.0),
    ('2026-04-18', 'Pekanbaru',  7650.0, 12900.0, 20000.0, 24200.0, 24500.0),
    ('2026-04-18', 'Makassar',   7650.0, 12600.0, 19700.0, 23900.0, 24200.0),
    ('2026-04-18', 'Palembang',  7650.0, 12600.0, 19700.0, 23900.0, 24200.0),
    # 2026-04-01 — April 1 revision
    ('2026-04-01', 'Jakarta',   10000.0, 12300.0, 13100.0, 14200.0, 14500.0),
    ('2026-04-01', 'Surabaya',   7650.0, 12300.0, 13100.0, 14200.0, 14500.0),
    ('2026-04-01', 'Denpasar',   7650.0, 12300.0, 13100.0, 14200.0, 14500.0),
    ('2026-04-01', 'Medan',      7650.0, 12600.0, 13350.0, 14500.0, 14800.0),
    ('2026-04-01', 'Pekanbaru',  7650.0, 12900.0, 13650.0, 14800.0, 15100.0),
    ('2026-04-01', 'Makassar',   7650.0, 12600.0, 13350.0, 14500.0, 14800.0),
    ('2026-04-01', 'Palembang',  7650.0, 12600.0, 13350.0, 14500.0, 14800.0),
    # 2026-03-01 — March revision (unchanged from Apr 1)
    ('2026-03-01', 'Jakarta',   10000.0, 12300.0, 13100.0, 14200.0, 14500.0),
    ('2026-03-01', 'Surabaya',   7650.0, 12300.0, 13100.0, 14200.0, 14500.0),
    ('2026-03-01', 'Denpasar',   7650.0, 12300.0, 13100.0, 14200.0, 14500.0),
    ('2026-03-01', 'Medan',      7650.0, 12600.0, 13350.0, 14500.0, 14800.0),
    ('2026-03-01', 'Pekanbaru',  7650.0, 12900.0, 13650.0, 14800.0, 15100.0),
    ('2026-03-01', 'Makassar',   7650.0, 12600.0, 13350.0, 14500.0, 14800.0),
    ('2026-03-01', 'Palembang',  7650.0, 12600.0, 13350.0, 14500.0, 14800.0),
    # 2026-02-01 — February revision
    ('2026-02-01', 'Jakarta',   10000.0, 11800.0, 12700.0, 13250.0, 13500.0),
    ('2026-02-01', 'Surabaya',   7650.0, 11800.0, 12700.0, 13250.0, 13500.0),
    ('2026-02-01', 'Denpasar',   7650.0, 11800.0, 12700.0, 13250.0, 13500.0),
    ('2026-02-01', 'Medan',      7650.0, 12100.0, 13000.0, 13550.0, 13800.0),
    ('2026-02-01', 'Pekanbaru',  7650.0, 12400.0, 13250.0, 13850.0, 14100.0),
    ('2026-02-01', 'Makassar',   7650.0, 12100.0, 13000.0, 13550.0, 13800.0),
    ('2026-02-01', 'Palembang',  7650.0, 12100.0, 13000.0, 13550.0, 13800.0),
    # 2026-01-01 — January revision
    ('2026-01-01', 'Jakarta',   10000.0, 12350.0, 13400.0, 13500.0, 13600.0),
    ('2026-01-01', 'Surabaya',   7650.0, 12350.0, 13400.0, 13500.0, 13600.0),
    ('2026-01-01', 'Denpasar',   7650.0, 12350.0, 13400.0, 13500.0, 13600.0),
    ('2026-01-01', 'Medan',      7650.0, 12650.0, 13700.0, 13800.0, 13900.0),
    ('2026-01-01', 'Pekanbaru',  7650.0, 12950.0, 13950.0, 14100.0, 14200.0),
    ('2026-01-01', 'Makassar',   7650.0, 12650.0, 13700.0, 13800.0, 13900.0),
    ('2026-01-01', 'Palembang',  7650.0, 12650.0, 13700.0, 13800.0, 13900.0),
]

YELLOW_ROWS = []  # 0-based row indices (relative to ROWS) to highlight yellow

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('indonesia')
        print("Found existing Indonesia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Indonesia sheet...")
        ws = sh.add_worksheet(title='indonesia', rows=max(len(ROWS)+100, 500), cols=10)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    batch_size = 500
    for i in range(0, len(all_rows), batch_size):
        batch = all_rows[i:i+batch_size]
        ws.update(batch, f'A{i+1}', value_input_option='USER_ENTERED')
        time.sleep(1)

    ws.format('A1:Z500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('C2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:Z{i+2}', yellow)
        time.sleep(0.3)

    print(f'\n✅ Indonesia sheet written — {len(ROWS)} rows + header.')
    print('Prices: IDR/litre')
    print('Sources: pertamina.com, cnbcindonesia.com, finance.detik.com')

if __name__ == '__main__':
    main()
