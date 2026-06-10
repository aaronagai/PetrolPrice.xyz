"""
add_norway.py
Creates/overwrites the Norway sheet in the Google Sheet.
Prices are national average retail pump prices in Norwegian Krone (NOK)
per litre.

Norway fuel pricing structure:
  There is no government-set maximum pump price in Norway. Prices are
  fully market-driven. Norway is not an EU member and is not covered by
  the EC Weekly Oil Bulletin. Statistics Norway (SSB) publishes monthly
  fuel price indices; GlobalPetrolPrices.com tracks weekly averages.

  Grades tracked:
    Blyfri 95 (RON 95, E10) — standard petrol; dominant grade → 'regular'
    Blyfri 98 (RON 98, E5)  — premium grade; ~2.5 NOK/L above 95 → 'premium'
    Diesel                  — standard auto diesel → 'diesel'

  NOTE: premium values are estimated as regular + NOK 2.50 throughout.

  Despite being one of the world's largest oil exporters, Norway has
  among the highest fuel prices in Europe. This is by deliberate policy:
    Road use tax (veibruksavgift): ~6.47 NOK/L petrol, ~4.58 NOK/L diesel
    CO2 tax: ~2.06 NOK/L (increasing annually)
    VAT: 25%
  The rationale is to internalise the environmental cost of driving and
  fund the transition to electric vehicles (Norway leads the world in EV
  adoption, with ~90%+ of new car sales being EVs in 2025).

  Temporary tax cut — Hormuz crisis response (Apr 1, 2026):
    Parliament reduced: petrol −4.41 NOK/L; diesel −2.85 NOK/L.
    Effect: prices dropped by those amounts from Apr 1 2026 onward.
    Note: media reported "backfires" as prices still remained elevated
    due to ongoing crude prices; retailers absorbed some of the cut.

Key price events:
  2020-05: COVID demand collapse — petrol fell to ~NOK 13.5/L
  2022-06-06: Ukraine war all-time petrol high — NOK 26.93/L
  2022: Annual avg elevated; no temporary relief measures introduced
  2025: Stable period — petrol ~NOK 18.0–18.5/L
  2026-03-23: Diesel all-time high — NOK 27.24/L (Hormuz crisis peak)
  2026-04-01: Tax cut: −4.41 NOK/L petrol, −2.85 NOK/L diesel
  2026-05-25: Petrol ~NOK 20.70/L; diesel ~NOK 21.49/L (confirmed)

Currency: Norwegian Krone (NOK). Prices in NOK/litre.

Sources:
  SSB — Statistics Norway (ssb.no/statbank/table/09654) — monthly fuel prices
  GlobalPetrolPrices.com/Norway — weekly averages
  newsinenglish.no — 2026 tax cut reporting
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
# Norwegian national average retail prices (NOK/litre, VAT inclusive).
# regular = Blyfri 95 (RON 95); premium = Blyfri 98 est. as regular + 2.50;
# diesel = standard auto diesel.
# Confirmed rows = white; estimated rows = yellow (YELLOW_ROWS below).
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026 — Hormuz crisis spike; tax cut Apr 1 (−4.41 NOK petrol, −2.85 NOK diesel)
    ('2026-05-25', 20.70, 23.20, 21.49),  # confirmed — GlobalPetrolPrices May 25
    ('2026-05-11', 20.70, 23.20, 21.49),  # confirmed — GlobalPetrolPrices May 11
    ('2026-04-27', 21.20, 23.70, 22.00),  # estimated — post-tax-cut, declining
    ('2026-04-13', 22.50, 25.00, 23.50),  # estimated — tax cut in effect; still elevated
    ('2026-04-01', 23.80, 26.30, 25.50),  # estimated — tax cut effective; pre-cut was ~28/27
    ('2026-03-23', 27.50, 30.00, 27.24),  # diesel confirmed — GlobalPetrolPrices peak; petrol estimated
    ('2026-03-09', 24.00, 26.50, 24.50),  # estimated — rapid Hormuz spike
    ('2026-03-02', 20.50, 23.00, 19.80),  # estimated — pre-crisis
    # 2026 Jan–Feb — pre-crisis, stable
    ('2026-02-09', 19.50, 22.00, 18.80),  # estimated
    ('2026-01-12', 18.80, 21.30, 17.90),  # estimated — Jan 2026 baseline
    # 2025 — stable declining year
    ('2025-12-28', 18.30, 20.80, 17.40),  # estimated — year-end 2025
    ('2025-10-06', 18.50, 21.00, 17.60),  # estimated — Q4 2025
    ('2025-07-07', 18.20, 20.70, 17.30),  # estimated — mid-2025
    ('2025-04-07', 18.60, 21.10, 17.70),  # estimated — Q2 2025
    ('2025-01-06', 18.80, 21.30, 17.90),  # estimated — early 2025
    # 2024
    ('2024-07-01', 19.00, 21.50, 18.10),  # estimated — mid-2024
    ('2024-01-08', 19.80, 22.30, 18.80),  # estimated — Jan 2024
    # 2023
    ('2023-07-03', 19.50, 22.00, 18.60),  # estimated — mid-2023
    ('2023-01-02', 20.20, 22.70, 19.30),  # estimated — Jan 2023 (post-2022 descent)
    # 2022 — Ukraine war spike (no relief measures in Norway)
    ('2022-09-26', 22.10, 24.60, 22.00),  # estimated — elevated post-peak
    ('2022-06-06', 26.93, 29.43, 24.50),  # petrol confirmed all-time high — GlobalPetrolPrices
    ('2022-01-03', 21.50, 24.00, 18.60),  # estimated — pre-Ukraine Jan 2022
    # 2021
    ('2021-01-04', 15.50, 18.00, 13.80),  # estimated — COVID recovery
    # 2020 — COVID demand collapse
    ('2020-05-11', 13.50, 16.00, 12.50),  # estimated — COVID low
    # 2019 — pre-COVID baseline
    ('2019-01-07', 16.50, 19.00, 14.80),  # estimated — stable pre-COVID year
]

# Confirmed rows (0-based): 0 (May 25 2026), 1 (May 11), 5 (Mar 23 diesel), 21 (Jun 2022 petrol high)
YELLOW_ROWS = [2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 23, 24]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('norway')
        print("Found existing Norway sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Norway sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='norway', rows=60, cols=6)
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

    confirmed = len(ROWS) - len(YELLOW_ROWS)
    print(f'\n✅ Norway sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} confirmed rows; {len(YELLOW_ROWS)} estimated rows (yellow).')
    print('Prices: NOK/litre. National average retail price.')
    print('NOTE: Not EU member — no EC Oil Bulletin coverage. Source: SSB / GlobalPetrolPrices.')
    print('NOTE: premium (Blyfri 98) estimated as regular + NOK 2.50 throughout.')
    print('NOTE: Apr 1 2026 tax cut: −4.41 NOK/L petrol, −2.85 NOK/L diesel (Hormuz response).')
    print('Sources: ssb.no | globalpetrolprices.com/Norway | newsinenglish.no')

if __name__ == '__main__':
    main()
