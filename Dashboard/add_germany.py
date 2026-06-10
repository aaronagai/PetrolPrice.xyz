"""
add_germany.py
Creates/overwrites the Germany sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Germany, in EUR per litre.

Germany fuel pricing structure:
  There is no government-set maximum pump price in Germany. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Germany
  reports Euro 95 (Super E10) and diesel as national averages.

  Grades tracked:
    Super E10 (Euro 95, E10) — standard petrol (RON 95, up to 10% ethanol);
                               dominant grade at German pumps → 'regular'
    Super Plus (Euro 98, E5) — premium grade (RON 98, max 5% ethanol);
                               ~14 cpl above E10 → 'premium'
    Diesel                   — standard auto diesel → 'diesel'

  NOTE: Super Plus premium values are estimated as regular + EUR 0.14.
  The EC Oil Bulletin publishes Euro 95 and diesel only for Germany.

  Taxes included: Energiesteuer (energy tax, ~65.45c/L petrol,
  ~47.04c/L diesel) + MwSt (VAT 19%). Tax share: ~48.7% of pump price.
  Germany consistently ranks #22–24 of 27 EU countries (expensive).

  Temporary Tankrabatt 2022: Government cut energy tax for 3 months.
    June 1 – August 31 2022: −29.55c/L petrol; −14.04c/L diesel
  Without Tankrabatt, June 2022 peak would have been ~€2.20+/L E10.

  Temporary 17c/L tax cut 2026 (Hormuz crisis response):
    Approx. May 1 – June 30 2026: −17c/L on petrol and diesel.
    Prices from May 2026 are ~17c/L lower than they would otherwise be.

Key price events:
  2020-05: COVID demand collapse — E10 fell to ~€1.17/L nationally
  2022-03: Ukraine war spike — E10 reached ~€2.20/L before Tankrabatt
  2022-06-01: Tankrabatt started (−29.55c/L petrol); prices dropped sharply
  2022-09-01: Tankrabatt ended; prices rose ~25c/L overnight
  2025: Stable period — E10 average €1.737/L; diesel €1.605/L (annual avg)
  2026-03-09: Hormuz spike begins — E10 jumped from €1.888 to €2.075/week
  2026-04-06: All-time diesel high €2.434/L; E10 peaked at €2.241/L
  2026-05-01: Approx. start of 17c/L government tax cut
  2026-05-25: E10 €2.025/L; diesel €1.936/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €). All prices EC Oil Bulletin confirmed unless noted.

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Germany (CC BY 4.0) — 52-week history confirmed
  Clean Energy Wire (cleanenergywire.org) — 2026 crisis reporting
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
# EC Oil Bulletin — Germany national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = Super E10 (Euro 95); premium = Super Plus (E5) est. as regular + 0.14;
# diesel = standard diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 2.025, 2.165, 1.936),
    ('2026-05-18', 2.043, 2.183, 1.972),
    ('2026-05-11', 2.016, 2.156, 1.970),
    ('2026-05-04', 2.063, 2.203, 2.088),  # ~17c tax cut in effect from approx May 1
    ('2026-04-27', 2.144, 2.284, 2.181),
    ('2026-04-20', 2.106, 2.246, 2.133),
    ('2026-04-13', 2.141, 2.281, 2.275),
    ('2026-04-06', 2.241, 2.381, 2.434),  # all-time diesel high; E10 2026 peak
    ('2026-03-30', 2.134, 2.274, 2.286),
    ('2026-03-23', 2.130, 2.270, 2.297),
    ('2026-03-16', 2.085, 2.225, 2.146),
    ('2026-03-09', 2.075, 2.215, 2.163),  # sharp Hormuz spike begins
    ('2026-03-02', 1.888, 2.028, 1.812),
    ('2026-02-23', 1.824, 1.964, 1.733),
    ('2026-02-16', 1.809, 1.949, 1.711),
    ('2026-02-09', 1.804, 1.944, 1.714),
    ('2026-02-02', 1.800, 1.940, 1.722),
    ('2026-01-26', 1.793, 1.933, 1.696),
    ('2026-01-19', 1.793, 1.933, 1.694),
    ('2026-01-12', 1.789, 1.929, 1.682),
    ('2026-01-05', 1.780, 1.920, 1.675),
    ('2025-12-29', 1.704, 1.844, 1.593),
    ('2025-12-22', 1.690, 1.830, 1.580),
    ('2025-12-15', 1.699, 1.839, 1.590),
    ('2025-12-08', 1.714, 1.854, 1.612),
    ('2025-12-01', 1.727, 1.867, 1.633),
    ('2025-11-24', 1.736, 1.876, 1.657),
    ('2025-11-17', 1.745, 1.885, 1.638),
    ('2025-11-10', 1.732, 1.872, 1.636),
    ('2025-11-03', 1.725, 1.865, 1.606),
    ('2025-10-27', 1.726, 1.866, 1.594),
    ('2025-10-20', 1.702, 1.842, 1.548),
    ('2025-10-13', 1.720, 1.860, 1.584),
    ('2025-10-06', 1.721, 1.861, 1.590),
    ('2025-09-29', 1.717, 1.857, 1.592),
    ('2025-09-22', 1.715, 1.855, 1.584),
    ('2025-09-15', 1.715, 1.855, 1.583),
    ('2025-09-08', 1.711, 1.851, 1.576),
    ('2025-09-01', 1.702, 1.842, 1.562),
    ('2025-08-25', 1.709, 1.849, 1.565),
    ('2025-08-18', 1.701, 1.841, 1.557),
    ('2025-08-11', 1.711, 1.851, 1.580),
    ('2025-08-04', 1.726, 1.866, 1.606),
    ('2025-07-28', 1.719, 1.859, 1.608),
    ('2025-07-21', 1.726, 1.866, 1.619),
    ('2025-07-14', 1.725, 1.865, 1.616),
    ('2025-07-07', 1.729, 1.869, 1.610),
    ('2025-06-30', 1.733, 1.873, 1.604),
    ('2025-06-23', 1.760, 1.900, 1.633),
    ('2025-06-16', 1.743, 1.883, 1.579),
    ('2025-06-09', 1.720, 1.860, 1.545),
    ('2025-06-02', 1.718, 1.858, 1.541),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.762, 1.902, 1.626),  # estimated — Q1 2025 (above annual avg 1.737/1.605)
    ('2024-07-01', 1.790, 1.930, 1.645),  # estimated — mid-2024 (annual avg 1.792/1.647)
    ('2024-01-08', 1.820, 1.960, 1.665),  # estimated — Jan 2024
    ('2023-07-03', 1.870, 2.010, 1.760),  # estimated — mid-2023 (annual avg 1.850/1.728)
    ('2023-01-02', 1.990, 2.130, 1.860),  # estimated — Jan 2023 (post-Tankrabatt surge then descent)
    ('2022-09-26', 1.980, 2.120, 2.040),  # estimated — Tankrabatt ended Sep 1; prices jumped back
    ('2022-06-06', 1.870, 2.010, 1.920),  # estimated — Tankrabatt in effect (−29.55c/L petrol, −14.04c/L diesel)
    ('2022-01-03', 1.700, 1.840, 1.680),  # estimated — pre-Ukraine Jan 2022 (annual avg 1.923/1.954)
    ('2021-01-04', 1.430, 1.570, 1.250),  # estimated — COVID recovery (annual avg 1.583/1.389)
    ('2020-05-04', 1.165, 1.305, 1.040),  # estimated — COVID demand collapse
    ('2019-01-07', 1.378, 1.518, 1.220),  # estimated — pre-COVID baseline (annual avg 1.416/1.255)
]

# 0-based indices that are estimated (yellow highlighting)
# Confirmed: rows 0–51 (52-week EC Oil Bulletin history)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('germany')
        print("Found existing Germany sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Germany sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='germany', rows=100, cols=6)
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
    print(f'\n✅ Germany sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre. EC Oil Bulletin national average.')
    print('NOTE: premium (Super Plus E5) estimated as regular + EUR 0.14; no official EC series.')
    print('NOTE: Jun–Aug 2022 Tankrabatt: −29.55c/L petrol, −14.04c/L diesel (shown in data).')
    print('NOTE: Approx. May–Jun 2026: 17c/L tax cut in effect (Hormuz crisis response).')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Germany | cleanenergywire.org')

if __name__ == '__main__':
    main()
