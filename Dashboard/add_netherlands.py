"""
add_netherlands.py
Creates/overwrites the Netherlands sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for the Netherlands, in EUR per litre.

Netherlands fuel pricing structure:
  There is no government-set maximum pump price in the Netherlands. Prices
  are fully market-driven. The EC surveys prices weekly (Monday) and the
  Netherlands reports Euro 95 and diesel as national averages.

  Grades tracked:
    Euro 95 (E10) — standard petrol (RON 95); dominant grade → 'regular'
    Super Plus     — premium grade (RON 98, E5); ~14 cpl above E10 → 'premium'
    Diesel         — standard auto diesel → 'diesel'

  NOTE: Super Plus premium values are estimated as regular + EUR 0.14.
  The EC Oil Bulletin publishes Euro 95 and diesel only.

  The Netherlands consistently ranks #26–27 of 27 EU countries — among
  the most expensive in Europe. This is due to the highest excise duty
  in the EU: €0.840/L on petrol (vs. EU average ~€0.56/L). VAT is 21%.
  Tax share: ~52.9% of pump price.

  Temporary excise cut 2022 (Ukraine war response):
    April 1 – December 31 2022: −17.3c/L petrol; −11.1c/L diesel.
  Without this cut, 2022 peak prices would have been ~€2.30+/L for E95.

  No equivalent tax cut was implemented during the 2026 Hormuz crisis.
  The Netherlands maintained full excise rates throughout, keeping it
  among the highest-priced countries in Europe during the spike.

Key price events:
  2020: COVID demand collapse — E95 fell to ~€1.43/L
  2022-06: Ukraine war peak (with excise cut in effect) — E95 ~€2.12/L
  2022-04-01: Temporary excise cut started (−17.3c/L petrol)
  2023: Post-excise-cut descent — E95 ~€1.92/L annual average
  2025: Broadly stable — E95 average €1.923/L; diesel €1.694/L
  2026-04-06: Hormuz crisis peak — E95 €2.363/L; diesel €2.585/L (all-time high)
  2026-05-25: E95 €2.387/L; diesel €2.263/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €). All prices EC Oil Bulletin confirmed unless noted.

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Netherlands (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Netherlands national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = Euro 95 (E10); premium = Super Plus est. as regular + 0.14;
# diesel = standard diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 2.387, 2.527, 2.263),
    ('2026-05-18', 2.388, 2.528, 2.285),
    ('2026-05-11', 2.341, 2.481, 2.309),
    ('2026-05-04', 2.389, 2.529, 2.366),
    ('2026-04-27', 2.324, 2.464, 2.311),
    ('2026-04-20', 2.279, 2.419, 2.296),
    ('2026-04-13', 2.316, 2.456, 2.469),
    ('2026-04-06', 2.363, 2.503, 2.585),  # all-time diesel high; near E95 all-time high
    ('2026-03-30', 2.334, 2.474, 2.463),
    ('2026-03-23', 2.347, 2.487, 2.475),
    ('2026-03-16', 2.262, 2.402, 2.264),
    ('2026-03-09', 2.172, 2.312, 2.255),
    ('2026-03-02', 2.070, 2.210, 1.889),
    ('2026-02-23', 2.062, 2.202, 1.873),
    ('2026-02-16', 2.040, 2.180, 1.827),
    ('2026-02-09', 2.026, 2.166, 1.817),
    ('2026-02-02', 2.027, 2.167, 1.818),
    ('2026-01-26', 2.027, 2.167, 1.816),
    ('2026-01-19', 2.034, 2.174, 1.829),
    ('2026-01-12', 2.017, 2.157, 1.810),
    ('2026-01-05', 1.979, 2.119, 1.754),
    ('2025-12-29', 1.890, 2.030, 1.677),
    ('2025-12-22', 1.881, 2.021, 1.665),
    ('2025-12-15', 1.920, 2.060, 1.715),
    ('2025-12-08', 1.942, 2.082, 1.745),
    ('2025-12-01', 1.950, 2.090, 1.766),
    ('2025-11-24', 1.967, 2.107, 1.805),
    ('2025-11-17', 1.972, 2.112, 1.779),
    ('2025-11-10', 1.945, 2.085, 1.771),
    ('2025-11-03', 1.945, 2.085, 1.736),
    ('2025-10-27', 1.948, 2.088, 1.720),
    ('2025-10-20', 1.939, 2.079, 1.686),
    ('2025-10-13', 1.942, 2.082, 1.702),
    ('2025-10-06', 1.936, 2.076, 1.704),
    ('2025-09-29', 1.947, 2.087, 1.720),
    ('2025-09-22', 1.949, 2.089, 1.708),
    ('2025-09-15', 1.949, 2.089, 1.707),
    ('2025-09-08', 1.938, 2.078, 1.703),
    ('2025-09-01', 1.921, 2.061, 1.678),
    ('2025-08-25', 1.911, 2.051, 1.661),
    ('2025-08-18', 1.894, 2.034, 1.655),
    ('2025-08-11', 1.902, 2.042, 1.684),
    ('2025-08-04', 1.912, 2.052, 1.706),
    ('2025-07-28', 1.892, 2.032, 1.704),
    ('2025-07-21', 1.897, 2.037, 1.714),
    ('2025-07-14', 1.902, 2.042, 1.684),
    ('2025-07-07', 1.902, 2.042, 1.684),
    ('2025-06-30', 1.915, 2.055, 1.695),
    ('2025-06-23', 1.928, 2.068, 1.718),
    ('2025-06-16', 1.907, 2.047, 1.648),
    ('2025-06-09', 1.887, 2.027, 1.611),
    ('2025-06-02', 1.886, 2.026, 1.606),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.960, 2.100, 1.730),  # estimated — Q1 2025 (annual avg 1.923/1.694)
    ('2024-07-01', 1.970, 2.110, 1.725),  # estimated — mid-2024 (annual avg 1.970/1.725)
    ('2024-01-08', 1.980, 2.120, 1.740),  # estimated — Jan 2024
    ('2023-07-03', 1.920, 2.060, 1.715),  # estimated — mid-2023 (annual avg 1.922/1.715)
    ('2023-01-02', 2.010, 2.150, 1.780),  # estimated — Jan 2023 (post-2022 descent)
    ('2022-09-26', 2.100, 2.240, 2.080),  # estimated — excise cut still in effect; elevated post-peak
    ('2022-06-06', 2.120, 2.260, 2.050),  # estimated — peak period; excise cut (−17.3c/L) in effect
    ('2022-01-03', 1.900, 2.040, 1.750),  # estimated — pre-Ukraine Jan 2022 (2022 avg 2.074/1.956)
    ('2021-01-04', 1.700, 1.840, 1.380),  # estimated — COVID recovery (2021 avg 1.818/1.464)
    ('2020-05-04', 1.430, 1.570, 1.160),  # estimated — COVID demand collapse
    ('2019-01-07', 1.580, 1.720, 1.310),  # estimated — pre-COVID baseline (2019 avg 1.648/1.357)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('netherlands')
        print("Found existing Netherlands sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Netherlands sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='netherlands', rows=100, cols=6)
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
    print(f'\n✅ Netherlands sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre. EC Oil Bulletin national average.')
    print('NOTE: premium (Super Plus E5) estimated as regular + EUR 0.14; no official EC series.')
    print('NOTE: Apr–Dec 2022 excise cut: −17.3c/L petrol, −11.1c/L diesel (shown in data).')
    print('NOTE: No tax cut during 2026 Hormuz crisis — Netherlands maintained full excise rates.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Netherlands')

if __name__ == '__main__':
    main()
