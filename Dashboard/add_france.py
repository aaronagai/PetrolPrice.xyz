"""
add_france.py
Creates/overwrites the France sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for France, in EUR per litre.

France fuel pricing structure:
  There is no government-set maximum pump price in France. Prices are
  fully market-driven. The European Commission surveys prices weekly
  (Monday) across all EU member states; France reports E10 petrol
  (SP95-E10) and diesel (Gazole/B7) as national averages.

  Grades tracked:
    SP95-E10 (Euro 95, E10) — standard petrol (RON 95, 10% bio-ethanol);
                              dominant grade at French pumps → 'regular'
    SP98      (Euro 98, E5) — premium grade (RON 98, max 5% ethanol);
                              ~12 cpl above E10 → 'premium'
    Diesel B7 (Gazole)      — standard auto diesel (max 7% biodiesel) → 'diesel'

  NOTE: SP98 premium values are estimated as regular + EUR 0.12 throughout.
  The EC Oil Bulletin publishes E10 and diesel only for France.

  France refines much of its petrol domestically (cheaper crude input) but
  imports the majority of its diesel as a refined product, making diesel
  more sensitive to supply disruptions than petrol.

  Taxes included: TICPE (Taxe Intérieure de Consommation sur les Produits
  Énergétiques) + TVA 20%. TICPE for E10: ~65.6c/L; for diesel: ~59.4c/L.

  Temporary fuel remise 2022: Government subsidised pump prices via a
  "remise carburant" (fuel discount) to cushion the Ukraine war spike.
    Apr 1 – Aug 31 2022: −15c/L on all fuels
    Sep 1 – Oct 31 2022: −10c/L
    Nov 1 – Dec 31 2022: −5c/L
  Without the remise, June 2022 prices would have been ~€2.07+/L for E10.

Key price events:
  2020-04/05: COVID demand collapse — E10 fell to ~€1.10/L nationally
  2022-06: Ukraine war peak (pre-remise) — E10 ~€2.07/L; diesel ~€1.96/L
  2022-04-01: Remise carburant introduced (−15c/L); cushioned pump prices
  2023-01: Remise fully ended; prices rose ~15c/L overnight
  2025: Stable period — E10 ~€1.65–1.75/L; diesel ~€1.55–1.68/L
  2026-02-09: Diesel confirmed €1.671/L (EC Oil Bulletin)
  2026-04-06: Hormuz crisis peak — diesel €2.375/L; E10 ~€2.05/L (record high)
  2026-04-11: Partial ceasefire; diesel dropped to ~€2.332/L
  2026-05-18: E10 €2.083/L; diesel €2.118/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/France (CC BY 4.0)
  Connexion France (connexionfrance.com) — 2026 crisis reporting
  IndexBox / Euronews — Hormuz crisis price data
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
# European Commission Weekly Oil Bulletin — France national average.
# Date = Monday of the survey week.
# regular = SP95-E10; premium = SP98 estimated as regular + EUR 0.12; diesel = B7 Gazole.
# Confirmed rows = white; estimated rows = yellow (YELLOW_ROWS list below).
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026 — Hormuz crisis spike (Apr 6 peak) then easing
    ('2026-05-18', 2.083, 2.203, 2.118),  # confirmed — EC Oil Bulletin May 18
    ('2026-05-11', 2.100, 2.220, 2.150),  # estimated — interpolated between May 4 and May 18
    ('2026-05-04', 2.120, 2.240, 2.200),  # estimated — declining from Apr peak
    ('2026-04-27', 2.020, 2.140, 2.280),  # estimated — rapid decline post-ceasefire
    ('2026-04-20', 2.030, 2.150, 2.310),  # estimated — diesel still elevated
    ('2026-04-13', 2.048, 2.168, 2.332),  # diesel confirmed — Connexion France Apr 13; E10 estimated
    ('2026-04-06', 2.050, 2.170, 2.375),  # diesel confirmed peak — Connexion France; E10 estimated
    ('2026-03-30', 1.970, 2.090, 2.180),  # estimated — rapid rise toward Apr peak
    ('2026-03-23', 1.890, 2.010, 2.050),  # estimated — Hormuz crisis building
    ('2026-03-16', 1.820, 1.940, 1.910),  # estimated — early spike
    ('2026-03-09', 1.770, 1.890, 1.830),  # estimated
    ('2026-03-02', 1.750, 1.870, 1.780),  # estimated
    # 2026 Jan–Feb — pre-crisis, gradual decline from late 2025
    ('2026-02-23', 1.740, 1.860, 1.680),  # estimated
    ('2026-02-16', 1.738, 1.858, 1.675),  # estimated
    ('2026-02-09', 1.735, 1.855, 1.671),  # diesel confirmed — EC Oil Bulletin Feb 9
    ('2026-02-02', 1.732, 1.852, 1.668),  # estimated
    ('2026-01-26', 1.728, 1.848, 1.662),  # estimated
    ('2026-01-19', 1.722, 1.842, 1.655),  # estimated
    ('2026-01-12', 1.718, 1.838, 1.650),  # estimated
    ('2026-01-05', 1.725, 1.845, 1.658),  # estimated — Jan 2026 baseline
    # 2025 Q4 — mild uptick then easing
    ('2025-12-29', 1.740, 1.860, 1.665),  # estimated
    ('2025-12-01', 1.755, 1.875, 1.672),  # estimated
    ('2025-11-03', 1.748, 1.868, 1.660),  # estimated
    ('2025-10-06', 1.735, 1.855, 1.645),  # estimated
    # 2025 Q3 — summer stable
    ('2025-09-01', 1.718, 1.838, 1.628),  # estimated
    ('2025-08-04', 1.722, 1.842, 1.632),  # estimated
    ('2025-07-07', 1.728, 1.848, 1.638),  # estimated
    # 2025 Q2 — gradual decline from Mar peak
    ('2025-06-02', 1.700, 1.820, 1.605),  # estimated
    ('2025-05-05', 1.718, 1.838, 1.622),  # estimated
    ('2025-04-07', 1.738, 1.858, 1.640),  # estimated
    ('2025-03-03', 1.762, 1.882, 1.665),  # estimated — Q1 2025 peak
    # 2025 Jan–Feb
    ('2025-01-06', 1.748, 1.868, 1.648),  # estimated — Jan 2025 baseline
    # 2024
    ('2024-07-01', 1.790, 1.910, 1.700),  # estimated — mid-2024
    ('2024-01-08', 1.820, 1.940, 1.730),  # estimated — Jan 2024
    # 2023 — post-remise, declining from 2022 peaks
    ('2023-07-03', 1.870, 1.990, 1.780),  # estimated — mid-2023
    ('2023-01-02', 1.960, 2.080, 1.900),  # estimated — Jan 2023 (remise just ended)
    # 2022 — Ukraine war spike + remise carburant
    ('2022-09-26', 1.820, 1.940, 1.790),  # estimated — remise (−10c/L) still in effect
    ('2022-06-06', 1.924, 2.044, 1.818),  # estimated — peak period with remise (−15c/L); ex-remise ~€2.07
    ('2022-04-04', 1.840, 1.960, 1.740),  # estimated — remise just started (−15c/L)
    ('2022-01-03', 1.700, 1.820, 1.660),  # estimated — pre-Ukraine Jan 2022
    # 2021
    ('2021-01-04', 1.340, 1.460, 1.230),  # estimated — COVID recovery
    # 2020 — COVID demand collapse
    ('2020-05-04', 1.100, 1.220, 1.040),  # estimated — COVID low
    # 2019 — pre-COVID baseline
    ('2019-01-07', 1.490, 1.610, 1.430),  # estimated — stable pre-COVID year
]

# 0-based indices that are estimated (yellow highlighting)
# Confirmed: index 0 (May 18 2026), index 6 (Apr 6 diesel), index 12 (Apr 13 diesel), index 14 (Feb 9 diesel)
YELLOW_ROWS = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 13, 15, 16, 17, 18, 19,
               20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31,
               32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('france')
        print("Found existing France sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new France sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='france', rows=100, cols=6)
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

    print(f'\n✅ France sheet written — {len(ROWS)} rows + header.')
    print(f'   {len(YELLOW_ROWS)} rows highlighted yellow (estimated); {len(ROWS)-len(YELLOW_ROWS)} confirmed.')
    print('Prices: EUR/litre. European Commission Weekly Oil Bulletin, national average.')
    print('NOTE: premium (SP98) estimated as regular + EUR 0.12; no official EC series for SP98.')
    print('NOTE: 2022 remise carburant (Apr–Dec): prices subsidised −5 to −15c/L.')
    print('Sources: energy.ec.europa.eu | connexionfrance.com | fuel-prices.eu/France')

if __name__ == '__main__':
    main()
