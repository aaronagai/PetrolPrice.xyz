"""
add_poland.py
Creates/overwrites the Poland sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Poland, in EUR per litre.

Poland fuel pricing structure:
  There is no government-set maximum pump price in Poland. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Poland
  reports Euro 95 and diesel as national averages.

  NOTE: Poland uses PLN (Polish Zloty) at the pump. The EC Bulletin
  converts to EUR at weekly ECB exchange rates. EUR values therefore
  reflect both fuel price changes AND PLN/EUR rate movements.

  Grades tracked:
    PB95 (Euro 95, E10) — standard petrol (RON 95) → 'regular'
    PB98 (Euro 98, E5)  — premium grade; ~12 cpl above PB95 → 'premium'
    Diesel (ON)         — standard auto diesel → 'diesel'

  NOTE: premium values are estimated as regular + EUR 0.12 throughout.

  Poland ranks #2 of 27 EU countries — the second cheapest in Europe.
  Key drivers:
    VAT: 8% on fuel — maintained from the 2022 anti-inflation shield
         (Poland cut fuel VAT to 0% in Feb 2022, then raised to 8%;
          the 8% rate remains in effect vs Poland's standard 23% VAT)
    Excise: €0.360/L petrol, €0.334/L diesel — well below EU average
    Total tax share: ~31.2% (EU average: ~47.3%)
  Germany next door is 33.9% more expensive for petrol.
  Despite low EUR pump prices, Poland's high inflation (14.4% in 2022,
  11.5% in 2023) means fuel affordability in PLN terms is more limited
  than EUR comparisons suggest.

  Anti-inflation shield 2022:
    February 1 – July 31 2022: VAT on fuel reduced to 0%
    August 1 – December 31 2022: VAT raised to 8%
    The 8% rate has been maintained since January 2023.

Key price events:
  2020: COVID demand collapse — E95 avg €1.000/L (annual)
  2022: Ukraine war spike — annual avg E95 €1.421/L (with 0-8% VAT relief)
  2022: Diesel annual avg €1.537/L — still elevated despite VAT cut
  2025: Declining year — E95 avg €1.402/L; diesel avg €1.428/L
  2026-03-30: Diesel all-time high €2.017/L (Hormuz crisis)
  2026-03-23: E95 Hormuz peak €1.687/L
  2026-05-25: E95 €1.512/L; diesel €1.586/L (EC Oil Bulletin confirmed)

Currency: EUR (converted from PLN by EC Bulletin at weekly ECB rates).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Poland (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Poland national average (EUR/litre, tax inclusive).
# Note: pump prices are in PLN; these are EC-converted EUR values.
# Date = Monday of the survey week.
# regular = PB95 (Euro 95 E10); premium = PB98 est. as regular + 0.12;
# diesel = standard ON diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 1.512, 1.632, 1.586),
    ('2026-05-18', 1.490, 1.610, 1.576),
    ('2026-05-11', 1.487, 1.607, 1.623),
    ('2026-05-04', 1.506, 1.626, 1.684),
    ('2026-04-27', 1.443, 1.563, 1.620),
    ('2026-04-20', 1.414, 1.534, 1.636),
    ('2026-04-13', 1.434, 1.554, 1.769),
    ('2026-04-06', 1.433, 1.553, 1.803),
    ('2026-03-30', 1.681, 1.801, 2.017),  # diesel all-time high
    ('2026-03-23', 1.687, 1.807, 1.992),  # E95 2026 peak
    ('2026-03-16', 1.578, 1.698, 1.782),
    ('2026-03-09', 1.500, 1.620, 1.731),
    ('2026-03-02', 1.375, 1.495, 1.427),
    ('2026-02-23', 1.377, 1.497, 1.424),
    ('2026-02-16', 1.363, 1.483, 1.411),
    ('2026-02-09', 1.350, 1.470, 1.404),
    ('2026-02-02', 1.347, 1.467, 1.399),
    ('2026-01-26', 1.342, 1.462, 1.400),
    ('2026-01-19', 1.344, 1.464, 1.403),
    ('2026-01-12', 1.360, 1.480, 1.417),
    ('2026-01-05', 1.349, 1.469, 1.418),
    ('2025-12-29', 1.356, 1.476, 1.426),
    ('2025-12-22', 1.366, 1.486, 1.436),
    ('2025-12-15', 1.385, 1.505, 1.453),
    ('2025-12-08', 1.394, 1.514, 1.466),
    ('2025-12-01', 1.403, 1.523, 1.480),
    ('2025-11-24', 1.413, 1.533, 1.489),
    ('2025-11-17', 1.422, 1.542, 1.460),
    ('2025-11-10', 1.398, 1.518, 1.428),
    ('2025-11-03', 1.391, 1.511, 1.422),
    ('2025-10-27', 1.397, 1.517, 1.418),
    ('2025-10-20', 1.384, 1.504, 1.397),
    ('2025-10-13', 1.377, 1.497, 1.394),
    ('2025-10-06', 1.389, 1.509, 1.408),
    ('2025-09-29', 1.387, 1.507, 1.404),
    ('2025-09-22', 1.360, 1.480, 1.380),
    ('2025-09-15', 1.367, 1.487, 1.386),
    ('2025-09-08', 1.365, 1.485, 1.377),
    ('2025-09-01', 1.364, 1.484, 1.375),
    ('2025-08-25', 1.361, 1.481, 1.381),
    ('2025-08-18', 1.373, 1.493, 1.394),
    ('2025-08-11', 1.373, 1.493, 1.402),
    ('2025-08-04', 1.376, 1.496, 1.408),
    ('2025-07-28', 1.380, 1.500, 1.415),
    ('2025-07-21', 1.394, 1.514, 1.432),
    ('2025-07-14', 1.394, 1.514, 1.419),
    ('2025-07-07', 1.403, 1.523, 1.413),
    ('2025-06-30', 1.415, 1.535, 1.427),
    ('2025-06-23', 1.386, 1.506, 1.395),
    ('2025-06-16', 1.342, 1.462, 1.330),
    ('2025-06-09', 1.347, 1.467, 1.334),
    ('2025-06-02', 1.345, 1.465, 1.331),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.400, 1.520, 1.430),  # estimated — Q1 2025 (annual avg 1.402/1.428)
    ('2024-07-01', 1.480, 1.600, 1.495),  # estimated — mid-2024 (annual avg 1.479/1.495)
    ('2024-01-08', 1.480, 1.600, 1.498),  # estimated — Jan 2024
    ('2023-07-03', 1.435, 1.555, 1.455),  # estimated — mid-2023 (annual avg 1.435/1.454)
    ('2023-01-02', 1.500, 1.620, 1.550),  # estimated — Jan 2023; VAT now at 8%
    ('2022-09-26', 1.450, 1.570, 1.600),  # estimated — 8% VAT from Aug; diesel elevated
    ('2022-06-06', 1.500, 1.620, 1.650),  # estimated — peak with 0% VAT (Feb–Jul 2022)
    ('2022-01-03', 1.350, 1.470, 1.420),  # estimated — pre-VAT-cut Jan 2022 (2022 avg 1.421/1.537)
    ('2021-01-04', 1.100, 1.220, 1.100),  # estimated — COVID recovery (2021 avg 1.200/1.181)
    ('2020-05-04', 0.880, 1.000, 0.900),  # estimated — COVID low (2020 avg 1.000/1.006)
    ('2019-01-07', 1.140, 1.260, 1.150),  # estimated — pre-COVID (2019 avg 1.163/1.174)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('poland')
        print("Found existing Poland sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Poland sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='poland', rows=100, cols=6)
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

    confirmed = len(ROWS) - len(YELLOW_ROWS)
    print(f'\n✅ Poland sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre (EC-converted from PLN at weekly ECB rates).')
    print('NOTE: premium (PB98) estimated as regular + EUR 0.12 throughout.')
    print('NOTE: #2/27 EU — second cheapest. 8% VAT maintained from 2022 anti-inflation shield.')
    print('NOTE: Poland standard VAT is 23%; fuel reduced rate of 8% kept since Aug 2022.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Poland')

if __name__ == '__main__':
    main()
