"""
add_bahrain.py
Creates/overwrites the Bahrain sheet in the Google Sheet.
Prices are Bahrain Fuel Pricing and Monitoring Committee official
pump prices in Bahraini Dinar (BHD/litre).

Bahrain fuel pricing history:
  Until Jan 12, 2016: subsidised prices (91 = 0.080, 95 = 0.100 BHD/L).
  Jan 12, 2016: First major subsidy reform in 35 years.
    Regular 91 (Jayyid)  → 0.125 BHD/L
    Premium 95 (Mumtaz)  → 0.160 BHD/L
  2017-01-01: Diesel adjusted to 0.140 BHD/L.
  2018-01-01: Diesel adjusted to 0.160 BHD/L.
  2018-01-08: Gasoline grades raised; Super 98 grade introduced.
    Regular 91  → 0.140 BHD/L
    Premium 95  → 0.200 BHD/L
    Super 98    → 0.235 BHD/L (new grade)
  2019-01-01: Final annual diesel adjustment to 0.180 BHD/L.
    All grades then FROZEN from Jan 2019 until Dec 2025 (6+ years).
  2025-12-30: NEW MONTHLY MECHANISM launched. Prices linked to
    global market movements and reviewed monthly by a permanent
    Fuel Pricing and Monitoring Committee (Ministry of Oil and
    Environment). Prices effective from the stated date each month.

FUEL TYPES:
  Regular 91 (Jayyid)   — economy unleaded (RON 91)
  Premium 95 (Mumtaz)   — standard unleaded (RON 95)
  Super 98              — premium unleaded (RON 98, introduced Jan 2018)
  Diesel                — auto diesel (subsidised rate for Bahraini fishermen)

NOTE: super_98 = 0.000 for rows before Jan 2018 (grade not yet available).
      Diesel pre-2016 is not included; the 2016 row diesel value is
      estimated from GlobalPetrolPrices.com historical data (~0.120 BHD/L).

Sources: Gulf Daily News (gdnonline.com), Bahrain News Agency (bna.bh),
         The Daily Tribune (newsofbahrain.com), Bahrain Confidential,
         TheFuelPrice.com/Fbh, GlobalPetrolPrices.com/Bahrain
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
# Bahrain Fuel Pricing and Monitoring Committee official pump prices (BHD/litre)
# Date = effective date. Pre-2026 rows: date of the price change event.
# 2026+ rows: first of each month (or actual effective date if mid-month).
# super_98 = 0.000 for rows before Jan 8, 2018 (grade not yet available).
HEADER = ['date', 'entry', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026 — Fuel Pricing and Monitoring Committee monthly reviews
    ('2026-05-02', 0.233, 0.269, 0.362, 0.229),  # confirmed — GDN May 1, 2026
    ('2026-04-01', 0.223, 0.253, 0.314, 0.220),  # confirmed — GDN / Bahrain Confidential Apr 1, 2026
    ('2026-03-01', 0.218, 0.235, 0.265, 0.200),  # estimated — no Mar announcement found; Feb rates extended
    ('2026-02-02', 0.218, 0.235, 0.265, 0.200),  # confirmed — monthly adjustment (referenced in Apr article)
    # 2025 — new monthly mechanism launched Dec 30, 2025
    ('2025-12-30', 0.220, 0.235, 0.265, 0.200),  # confirmed — GDN Dec 30, 2025 (new mechanism launch)
    # 2019–2025: all grades FROZEN at Jan 2019 levels for ~6 years
    ('2019-01-01', 0.140, 0.200, 0.235, 0.180),  # confirmed — annual diesel raise; all grades then frozen until Dec 2025
    # 2018
    ('2018-01-08', 0.140, 0.200, 0.235, 0.160),  # confirmed — gasoline raised, Super 98 introduced (TheFuelPrice.com)
    ('2018-01-01', 0.125, 0.160, 0.000, 0.160),  # confirmed — diesel raised to 0.160; 98 not yet available
    # 2017
    ('2017-01-01', 0.125, 0.160, 0.000, 0.140),  # confirmed — diesel raised to 0.140 (TheFuelPrice.com)
    # 2016 — first major subsidy reform in 35 years
    ('2016-01-12', 0.125, 0.160, 0.000, 0.120),  # confirmed (91/95 from reform); diesel estimated ~0.120 BHD/L
]

# Yellow rows (0-based index in ROWS) — estimated values
YELLOW_ROWS = [2, 9]
# 2 = Mar 2026 (no separate announcement found; assumed same as Feb)
# 9 = Jan 2016 (diesel value estimated from GlobalPetrolPrices historical min)

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('bahrain')
        print("Found existing Bahrain sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Bahrain sheet...")
        ws = sh.add_worksheet(title='bahrain', rows=40, cols=7)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:F500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:E{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Bahrain sheet written — {len(ROWS)} rows + header.")
    print("Prices: BHD/litre. Bahrain Fuel Pricing and Monitoring Committee official prices.")
    print("Note: super_98 = 0.000 for rows before Jan 8, 2018 (grade not yet available).")
    print("Note: Prices were frozen Jan 2019 – Dec 2025. Monthly mechanism launched Dec 30, 2025.")
    print("Sources: Gulf Daily News, Bahrain News Agency, TheFuelPrice.com, GlobalPetrolPrices.com")

if __name__ == '__main__':
    main()
