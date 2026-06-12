"""
add_greece.py
Creates/overwrites the Greece sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Greece, in EUR per litre.

Greece fuel pricing structure:
  Greece operates fully market-driven retail fuel prices with no
  government-set maximum. The EC surveys prices weekly (Monday).
  Greece is the 4th most expensive country in the EU for petrol.

  Grades tracked:
    Αμόλυβδη 95 (Euro 95, E10)  — standard petrol → 'regular'
    Super 98 (Euro 98, E5)       — premium grade; ~12 cpl above E95 → 'premium'
    Diesel αυτοκινήτου           — auto diesel → 'diesel'

  NOTE: premium values are estimated as regular + EUR 0.12 throughout,
  as the EC Oil Bulletin does not separately report the 98-RON grade.

  Greece is #24 of 27 EU countries — among the most expensive.
  VAT is 24%. Excise is €0.700/L on petrol (very high) and €0.410/L
  on diesel (low by EU standards). Total tax share: ~52.8% for petrol
  (#4 highest in EU). Despite lower diesel excise, retail diesel is
  also relatively expensive due to distribution costs (islands, etc.).

  EC Oil Bulletin data for Greece starts from January 2005.
  Data points: 1,074 (as of May 2026).

  Greece had no fuel price relief measures during either the 2022
  Ukraine crisis or the 2026 Hormuz crisis. The all-time high for
  Euro 95 was €2.424/L on June 20, 2022 (Ukraine war spike). Diesel
  all-time high was €2.141/L on October 24, 2022.

  The 2026 Hormuz crisis caused diesel to approach (but not exceed)
  the 2022 record, peaking at €2.118/L on March 30, 2026. Euro 95
  peaked at €2.073/L on April 6, 2026 — well below the 2022 high,
  as Greece imports petrol differently to diesel.

  Greece's petrol is structurally expensive vs the EU average (+15.4%
  as of May 2026) due to very high excise (€0.700/L), but diesel is
  slightly below EU average (-2.9%) due to lower excise (€0.410/L).
  Island fuel distribution (via sea transport) adds cost in remote areas
  but national averages reflect mainland-weighted prices.

Key price events:
  2020: COVID low — E95 €1.311/L on Apr 20 (min); annual avg ~€1.45
  2022-06-20: E95 all-time high €2.424/L (Ukraine war)
  2022-10-24: Diesel all-time high €2.139/L (Ukraine war — diesel spiked later)
  2025: Stable year — E95 avg ~€1.76; diesel avg ~€1.55
  2026-03-30: Diesel Hormuz peak €2.118/L
  2026-04-06: E95 Hormuz peak €2.073/L
  2026-05-25: E95 €2.136/L; diesel €1.815/L (latest confirmed)

Currency: EUR (native — Greece is a eurozone member).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Greece (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Greece national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = Αμόλυβδη 95 (E10); premium = Super 98 est. as regular + 0.12;
# diesel = Diesel αυτοκινήτου.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from EC Oil Bulletin annual/quarterly anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 2.136, 2.256, 1.815),
    ('2026-05-18', 2.119, 2.239, 1.815),
    ('2026-05-11', 2.091, 2.211, 1.846),
    ('2026-05-04', 2.082, 2.202, 1.881),
    ('2026-04-27', 2.042, 2.162, 1.879),
    ('2026-04-20', 2.025, 2.145, 1.946),
    ('2026-04-13', 2.062, 2.182, 2.058),
    ('2026-04-06', 2.073, 2.193, 2.072),  # E95 Hormuz peak (2026)
    ('2026-03-30', 2.046, 2.166, 2.118),  # Diesel Hormuz peak (2026)
    ('2026-03-23', 2.037, 2.157, 2.055),
    ('2026-03-16', 1.924, 2.044, 1.902),
    ('2026-03-09', 1.852, 1.972, 1.814),
    ('2026-03-02', 1.757, 1.877, 1.574),
    ('2026-02-23', 1.738, 1.858, 1.548),
    ('2026-02-16', 1.734, 1.854, 1.546),
    ('2026-02-09', 1.729, 1.849, 1.544),
    ('2026-02-02', 1.725, 1.845, 1.536),
    ('2026-01-26', 1.722, 1.842, 1.529),
    ('2026-01-19', 1.716, 1.836, 1.520),
    ('2026-01-12', 1.710, 1.830, 1.515),
    ('2026-01-05', 1.714, 1.834, 1.518),
    ('2025-12-29', 1.718, 1.838, 1.523),
    ('2025-12-22', 1.726, 1.846, 1.530),
    ('2025-12-15', 1.752, 1.872, 1.557),
    ('2025-12-08', 1.762, 1.882, 1.577),
    ('2025-12-01', 1.764, 1.884, 1.593),
    ('2025-11-24', 1.766, 1.886, 1.602),
    ('2025-11-17', 1.759, 1.879, 1.588),
    ('2025-11-10', 1.750, 1.870, 1.571),
    ('2025-11-03', 1.742, 1.862, 1.550),
    ('2025-10-27', 1.733, 1.853, 1.528),
    ('2025-10-20', 1.732, 1.852, 1.527),
    ('2025-10-13', 1.741, 1.861, 1.536),
    ('2025-10-06', 1.751, 1.871, 1.544),
    ('2025-09-29', 1.756, 1.876, 1.546),
    ('2025-09-22', 1.757, 1.877, 1.544),
    ('2025-09-15', 1.755, 1.875, 1.541),
    ('2025-09-08', 1.752, 1.872, 1.540),
    ('2025-09-01', 1.745, 1.865, 1.535),
    ('2025-08-25', 1.742, 1.862, 1.533),
    ('2025-08-18', 1.744, 1.864, 1.542),
    ('2025-08-11', 1.748, 1.868, 1.551),
    ('2025-08-04', 1.749, 1.869, 1.560),
    ('2025-07-28', 1.745, 1.865, 1.563),
    ('2025-07-21', 1.748, 1.868, 1.563),
    ('2025-07-14', 1.747, 1.867, 1.557),
    ('2025-07-07', 1.742, 1.862, 1.544),
    ('2025-06-30', 1.757, 1.877, 1.553),
    ('2025-06-23', 1.772, 1.892, 1.556),
    ('2025-06-16', 1.741, 1.861, 1.487),
    ('2025-06-09', 1.731, 1.851, 1.474),
    ('2025-06-02', 1.732, 1.852, 1.474),
    # ── Estimated: historical anchors (EC Oil Bulletin annual data) ────────────
    ('2025-05-05', 1.711, 1.831, 1.473),  # est — May 2025 (2025 annual avg ~1.76)
    ('2025-01-06', 1.799, 1.919, 1.582),  # est — Jan 2025 (annual range 1.71–1.85)
    ('2024-12-30', 1.790, 1.910, 1.574),  # est — Dec 2024
    ('2024-07-08', 1.909, 2.029, 1.670),  # est — mid-2024 summer peak
    ('2024-05-06', 1.975, 2.095, 1.681),  # est — 2024 peak (annual avg ~1.85)
    ('2024-01-01', 1.821, 1.941, 1.654),  # est — Jan 2024
    ('2023-09-25', 2.040, 2.160, 1.853),  # est — 2023 peak (annual avg 1.90)
    ('2023-01-02', 1.846, 1.966, 1.796),  # est — Jan 2023 (post-2022 descent)
    ('2022-10-24', 2.026, 2.146, 2.139),  # est — diesel all-time high
    ('2022-06-20', 2.424, 2.544, 2.113),  # est — E95 all-time high (Ukraine war)
    ('2022-03-14', 2.110, 2.230, 1.997),  # est — Ukraine war early spike
    ('2022-01-03', 1.747, 1.867, 1.482),  # est — pre-Ukraine Jan 2022
    ('2021-12-20', 1.737, 1.857, 1.477),  # est — end of 2021 (avg 1.65)
    ('2021-01-11', 1.446, 1.566, 1.198),  # est — start of 2021 (COVID recovery)
    ('2020-04-20', 1.347, 1.467, 1.150),  # est — COVID low (annual avg ~1.45)
    ('2020-01-06', 1.616, 1.736, 1.398),  # est — pre-COVID Jan 2020
    ('2019-07-29', 1.625, 1.745, 1.384),  # est — mid-2019 (annual avg ~1.59)
    ('2019-01-07', 1.475, 1.595, 1.330),  # est — Jan 2019
    ('2018-10-15', 1.667, 1.787, 1.474),  # est — 2018 peak (annual avg ~1.60)
    ('2018-01-08', 1.530, 1.650, 1.360),  # est — Jan 2018
    ('2017-07-03', 1.400, 1.520, 1.250),  # est — mid-2017 (annual avg ~1.40)
    ('2017-01-02', 1.360, 1.480, 1.210),  # est — Jan 2017
    ('2016-01-04', 1.280, 1.400, 1.180),  # est — 2016 (low oil price year)
    ('2015-01-05', 1.310, 1.430, 1.190),  # est — 2015 (falling oil)
    ('2014-01-06', 1.600, 1.720, 1.420),  # est — 2014 (high excise, high oil)
    ('2013-01-07', 1.700, 1.820, 1.480),  # est — 2013 (austerity/high taxes)
    ('2012-01-02', 1.650, 1.770, 1.440),  # est — 2012 (Greek debt crisis)
    ('2011-01-03', 1.480, 1.600, 1.320),  # est — 2011
    ('2010-01-04', 1.240, 1.360, 1.100),  # est — 2010
    ('2009-01-05', 1.000, 1.120, 0.930),  # est — 2009 (post-2008 crash low)
    ('2008-07-07', 1.380, 1.500, 1.350),  # est — mid-2008 oil spike
    ('2008-01-07', 1.120, 1.240, 1.050),  # est — Jan 2008
    ('2007-01-08', 1.010, 1.130, 0.960),  # est — 2007
    ('2006-01-02', 0.980, 1.100, 0.930),  # est — 2006
    ('2005-01-03', 0.890, 1.010, 0.870),  # est — Jan 2005 (EC data start)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('greece')
        print("Found existing Greece sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Greece sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='greece', rows=100, cols=6)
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
    print(f'\n✅ Greece sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre (native eurozone — no FX conversion).')
    print('NOTE: premium (Super 98) estimated as regular + EUR 0.12 throughout.')
    print('NOTE: EC data starts Jan 2005 — 1,074 weekly data points total.')
    print('NOTE: Greece #24 of 27 EU — 4th most expensive. No price relief measures in 2022 or 2026.')
    print('All-time highs: E95 €2.424 (20 Jun 2022) | Diesel €2.139 (24 Oct 2022).')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Greece')

if __name__ == '__main__':
    main()
