"""
add_italy.py
Creates/overwrites the Italy sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Italy, in EUR per litre.

Italy fuel pricing structure:
  There is no government-set maximum pump price in Italy. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Italy
  reports Euro 95 (SP95) and diesel as national averages. Italy also
  publishes real-time station-level prices via MIMIT (Ministero delle
  Imprese e del Made in Italy) open data, covering ~21,900 stations.

  Grades tracked:
    SP95 (Euro 95, E10) — standard petrol (RON 95) → 'regular'
    SP98 (Euro 98, E5)  — premium grade (RON 98); ~14 cpl above SP95 → 'premium'
    Diesel (Gasolio)    — standard auto diesel → 'diesel'

  NOTE: SP98 premium confirmed at ~€0.14/L above SP95 from live MIMIT data
  (May 2026: SP95 €1.949/L live, SP98 €2.089/L live). Applied as regular + 0.14.

  Italy ranks #20 of 27 EU countries — above EU average. VAT is 22%
  (one of the highest in the EU). Excise: €0.623/L petrol, €0.573/L diesel.
  Italy has an extensive tolled motorway (autostrada) network operated by
  private concessionaires; toll costs are separate from fuel prices.

  Temporary excise cut 2022 (Ukraine war response):
    ~March 22 – December 31 2022: −25c/L on petrol and diesel.
    Extended multiple times. Without this cut, 2022 peak E95 would have
    been ~€2.14+/L. Annual average was still elevated at €1.814/L.

Key price events:
  2020: COVID demand collapse — E95 avg €1.432/L; fell to ~€1.08/L low
  2022-06: Ukraine war peak (with excise cut) — E95 ~€1.89/L
  2022-03-22: Temporary excise cut introduced (−25c/L); extended to Dec 31
  2023: Post-cut year — E95 avg €1.867/L (excise restored, prices fell)
  2025: Declining year — E95 avg €1.733/L; diesel avg €1.653/L
  2026-04-13: Hormuz crisis diesel peak — €2.153/L; E95 €1.783/L
  2026-05-25: E95 €1.964/L; diesel €1.989/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €). All prices EC Oil Bulletin confirmed unless noted.

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Italy (CC BY 4.0) — 52-week history confirmed
  MIMIT Open Data (mimit.gov.it) — real-time station prices (SP98 premium)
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
# EC Oil Bulletin — Italy national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = SP95 (Euro 95 E10); premium = SP98 estimated as regular + 0.14;
# diesel = standard gasolio.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 1.964, 2.104, 1.989),
    ('2026-05-18', 1.937, 2.077, 1.983),
    ('2026-05-11', 1.933, 2.073, 2.020),
    ('2026-05-04', 1.789, 1.929, 2.046),
    ('2026-04-27', 1.732, 1.872, 2.060),
    ('2026-04-20', 1.763, 1.903, 2.115),
    ('2026-04-13', 1.783, 1.923, 2.153),  # diesel 2026 peak
    ('2026-04-06', 1.762, 1.902, 2.092),
    ('2026-03-30', 1.733, 1.873, 2.033),
    ('2026-03-23', 1.779, 1.919, 2.023),
    ('2026-03-16', 1.819, 1.959, 2.034),
    ('2026-03-09', 1.745, 1.885, 1.869),
    ('2026-03-02', 1.670, 1.810, 1.721),
    ('2026-02-23', 1.655, 1.795, 1.702),
    ('2026-02-16', 1.648, 1.788, 1.696),
    ('2026-02-09', 1.645, 1.785, 1.691),
    ('2026-02-02', 1.642, 1.782, 1.682),
    ('2026-01-26', 1.635, 1.775, 1.673),
    ('2026-01-19', 1.626, 1.766, 1.661),
    ('2026-01-12', 1.627, 1.767, 1.660),
    ('2026-01-05', 1.655, 1.795, 1.644),
    ('2025-12-29', 1.679, 1.819, 1.629),
    ('2025-12-22', 1.690, 1.830, 1.643),
    ('2025-12-15', 1.708, 1.848, 1.665),
    ('2025-12-08', 1.718, 1.858, 1.684),
    ('2025-12-01', 1.727, 1.867, 1.701),
    ('2025-11-24', 1.731, 1.871, 1.703),
    ('2025-11-17', 1.720, 1.860, 1.683),
    ('2025-11-10', 1.706, 1.846, 1.654),
    ('2025-11-03', 1.695, 1.835, 1.632),
    ('2025-10-27', 1.684, 1.824, 1.609),
    ('2025-10-20', 1.690, 1.830, 1.616),
    ('2025-10-13', 1.699, 1.839, 1.625),
    ('2025-10-06', 1.709, 1.849, 1.636),
    ('2025-09-29', 1.712, 1.852, 1.638),
    ('2025-09-22', 1.714, 1.854, 1.638),
    ('2025-09-15', 1.711, 1.851, 1.635),
    ('2025-09-08', 1.705, 1.845, 1.630),
    ('2025-09-01', 1.697, 1.837, 1.623),
    ('2025-08-25', 1.695, 1.835, 1.622),
    ('2025-08-18', 1.701, 1.841, 1.631),
    ('2025-08-11', 1.709, 1.849, 1.641),
    ('2025-08-04', 1.713, 1.853, 1.649),
    ('2025-07-28', 1.721, 1.861, 1.660),
    ('2025-07-21', 1.727, 1.867, 1.664),
    ('2025-07-14', 1.729, 1.869, 1.663),
    ('2025-07-07', 1.734, 1.874, 1.664),
    ('2025-06-30', 1.747, 1.887, 1.676),
    ('2025-06-23', 1.734, 1.874, 1.643),
    ('2025-06-16', 1.697, 1.837, 1.594),
    ('2025-06-09', 1.690, 1.830, 1.586),
    ('2025-06-02', 1.693, 1.833, 1.592),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.750, 1.890, 1.680),  # estimated — Q1 2025 (annual avg 1.733/1.653)
    ('2024-07-01', 1.820, 1.960, 1.715),  # estimated — mid-2024 (annual avg 1.821/1.717)
    ('2024-01-08', 1.825, 1.965, 1.720),  # estimated — Jan 2024
    ('2023-07-03', 1.870, 2.010, 1.795),  # estimated — mid-2023 (annual avg 1.867/1.795)
    ('2023-01-02', 1.960, 2.100, 1.930),  # estimated — Jan 2023 (excise restored)
    ('2022-09-26', 1.870, 2.010, 1.920),  # estimated — excise cut (−25c/L) still in effect; post-peak
    ('2022-06-06', 1.890, 2.030, 1.920),  # estimated — Ukraine war peak WITH excise cut (ex-cut would be ~2.14)
    ('2022-01-03', 1.700, 1.840, 1.680),  # estimated — pre-Ukraine Jan 2022 (2022 avg 1.814/1.815)
    ('2021-01-04', 1.530, 1.670, 1.380),  # estimated — COVID recovery (2021 avg 1.625/1.486)
    ('2020-05-04', 1.090, 1.230, 0.990),  # estimated — COVID low (2020 avg 1.432/1.318)
    ('2019-01-07', 1.535, 1.675, 1.445),  # estimated — pre-COVID (2019 avg 1.573/1.478)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('italy')
        print("Found existing Italy sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Italy sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='italy', rows=100, cols=6)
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
    print(f'\n✅ Italy sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre. EC Oil Bulletin national average.')
    print('NOTE: premium (SP98) estimated as regular + EUR 0.14 (confirmed from MIMIT live data May 2026).')
    print('NOTE: Mar 22 – Dec 31 2022: temporary excise cut −25c/L petrol and diesel.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Italy | mimit.gov.it')

if __name__ == '__main__':
    main()
