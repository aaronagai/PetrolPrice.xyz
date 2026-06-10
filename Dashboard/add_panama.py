"""
add_panama.py
Creates/overwrites the Panama sheet in the Google Sheet.
Prices are SNE (Secretaría Nacional de Energía) maximum pump prices,
Zone 1 (Panama City / Colón), in Panamanian Balboa (PAB/litre).

Panama fuel pricing structure:
  The SNE sets bi-weekly maximum retail prices every other Thursday,
  effective the following Friday at 06:00. Prices are zone-based;
  Zone 1 (Panama City and Colón) is the reference and lowest-priced zone.
  Stations may charge below the maximum to compete, never above.

  PAB is pegged 1:1 to USD — prices are effectively in USD.

  Fuel grades tracked:
    91 octane  — entry grade (cheapest, most widely sold)
    95 octane  — standard grade (regular); most vehicles use this
    Diesel     — auto diesel (used heavily by freight, buses, taxis)

  No 98 octane or premium diesel series is officially published separately.

Key price events:
  2020-04: COVID demand collapse — historic low, 95 octane ≈ PAB 0.47/L
  2022-06: All-time high — 95 octane peaked at PAB 1.59/L (Ukraine war + OPEC cuts)
  2022-07: Diesel all-time high — PAB 1.41/L
  Early 2026: Crude oil decline pushed 95 octane to multi-year low ~PAB 0.95/L
  2026-04-03: Largest single bi-weekly jump of 2026 (+0.111/L); oil >$100/bbl
  2026-04-17: Diesel 2026 peak at PAB 1.368/L (Hormuz crisis)
  2026-05-15: 95 octane surges to PAB 1.363/L; diesel eases

Currency: Panamanian Balboa (PAB), pegged 1:1 to USD.

Sources:
  SNE — energia.gob.pa (official bi-weekly resolutions)
  Newsroom Panama — newsroompanama.com
  El Capital Financiero — elcapitalfinanciero.com
  GlobalPetrolPrices.com/Panama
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
# SNE maximum retail prices, Zone 1 (Panama City), PAB per litre.
# Date = effective date (Friday of the bi-weekly cycle).
# entry = 91 octane; regular = 95 octane; diesel = auto diesel.
HEADER = ['date', 'entry', 'regular', 'diesel']

ROWS = [
    # 2026 — Hormuz crisis spike then partial easing
    ('2026-05-15', 1.279, 1.363, 1.324),  # confirmed — SNE May 15; 95oct up, diesel down (El Capital Financiero / Newsroom Panama)
    ('2026-05-01', 1.187, 1.271, 1.273),  # confirmed regular+diesel — SNE May 1 (Newsroom Panama); 91oct estimated from spread
    ('2026-04-17', 1.147, 1.231, 1.368),  # confirmed regular+diesel — SNE Apr 17; diesel 2026 high (Newsroom Panama)
    ('2026-04-03', 1.171, 1.255, 1.340),  # confirmed regular — SNE Apr 3; largest 2026 jump +0.111/L; oil >$100 (Newsroom Panama); diesel estimated
    ('2026-03-20', 1.060, 1.144, 1.070),  # confirmed regular — SNE Mar 20 rebound (Newsroom Panama); entry+diesel estimated
    ('2026-02-20', 0.868, 0.948, 0.940),  # confirmed — SNE pre-Mar-6 period; 95oct multi-year low; entry estimated from spread
    ('2026-01-01', 1.040, 1.120, 1.100),  # estimated — Jan 2026 baseline before crude decline
    # 2025
    ('2025-07-01', 1.090, 1.170, 1.130),  # estimated — mid-2025 stable period
    ('2025-01-01', 1.100, 1.185, 1.150),  # estimated — Jan 2025 baseline
    # 2024
    ('2024-07-01', 1.100, 1.180, 1.140),  # estimated — mid-2024
    ('2024-01-01', 1.060, 1.140, 1.100),  # estimated — Jan 2024
    # 2023
    ('2023-07-01', 1.070, 1.150, 1.110),  # estimated — mid-2023 (declining from 2022 peak)
    ('2023-01-01', 1.150, 1.230, 1.210),  # estimated — Jan 2023 (post-2022 descent)
    # 2022 — Russia-Ukraine war / OPEC all-time highs
    ('2022-07-01', 1.330, 1.420, 1.410),  # confirmed — diesel all-time high ~1.41; 95oct ~1.42 (GlobalPetrolPrices / historical reports)
    ('2022-06-01', 1.510, 1.590, 1.390),  # confirmed — 95oct all-time high PAB 1.59/L (La Nación / TupPolitica)
    ('2022-01-01', 0.970, 1.050, 1.000),  # estimated — pre-Ukraine Jan 2022 baseline
    # 2021
    ('2021-01-01', 0.680, 0.750, 0.720),  # estimated — post-COVID recovery
    # 2020 — COVID demand collapse
    ('2020-04-01', 0.390, 0.470, 0.450),  # confirmed — historic low; COVID lockdown collapse (GlobalPetrolPrices / TupPolitica)
    # 2019 — pre-COVID baseline
    ('2019-01-01', 0.920, 1.000, 0.960),  # estimated — stable pre-COVID year
]

# 0-based indices within ROWS that are estimated (yellow highlighting)
YELLOW_ROWS = [1, 3, 4, 6, 7, 8, 9, 10, 11, 12, 15, 16, 18]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('panama')
        print("Found existing Panama sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Panama sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='panama', rows=50, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Panama sheet written — {len(ROWS)} rows + header.')
    print(f'   {len(YELLOW_ROWS)} rows highlighted yellow (estimated).')
    print('Prices: PAB/litre (= USD; pegged 1:1). SNE Zone 1 maximum retail price.')
    print('Sources: energia.gob.pa | newsroompanama.com | elcapitalfinanciero.com | GlobalPetrolPrices.com/Panama')

if __name__ == '__main__':
    main()
