"""
add_belgium.py
Creates/overwrites the Belgium sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Belgium, in EUR per litre.

Belgium fuel pricing structure:
  There is no government-set maximum pump price in Belgium. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Belgium
  reports Euro 95 and diesel as national averages.

  Grades tracked:
    Euro 95 (E10) — standard petrol (RON 95); dominant grade → 'regular'
    Super Plus     — premium grade (RON 98, E5); ~12 cpl above E10 → 'premium'
    Diesel         — standard auto diesel → 'diesel'

  NOTE: Super Plus premium values are estimated as regular + EUR 0.12.
  The EC Oil Bulletin publishes Euro 95 and diesel only for Belgium.

  Belgium ranks #19 of 27 EU countries — mid-range. A distinctive feature
  is that Belgium applies the same excise duty to both petrol and diesel:
  €0.600/L each (most EU countries have lower diesel excise). This makes
  Belgian diesel comparatively expensive vs petrol relative to EU peers.
  VAT is 21%. Overall tax share ~47–48% of pump price.

  Belgium also applies a "cliquetfisc" (ratchet tax) mechanism: when oil
  prices fall, excise duty automatically increases to maintain government
  revenue. This dampens the benefit consumers feel when crude prices drop.

Key price events:
  2020: COVID demand collapse — E95 fell to ~€1.01/L (all-time low)
  2022-06: Ukraine war peak — E95 ~€2.01/L; diesel ~€2.20/L
  2022: Temporary excise relief measures introduced to cushion spike
  2025: Declining year — E95 annual avg €1.553/L; diesel €1.659/L
  2026-04-13: All-time diesel high €2.326/L (Hormuz crisis)
  2026-04-06: E95 €1.897/L; diesel €2.310/L
  2026-05-25: E95 €1.939/L; diesel €2.129/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €). All prices EC Oil Bulletin confirmed unless noted.

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Belgium (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Belgium national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = Euro 95 (E10); premium = Super Plus est. as regular + 0.12;
# diesel = standard diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 1.939, 2.059, 2.129),
    ('2026-05-18', 1.889, 2.009, 2.112),
    ('2026-05-11', 1.941, 2.061, 2.170),
    ('2026-05-04', 1.871, 1.991, 2.111),
    ('2026-04-27', 1.822, 1.942, 2.094),
    ('2026-04-20', 1.835, 1.955, 2.193),
    ('2026-04-13', 1.875, 1.995, 2.326),  # all-time diesel high
    ('2026-04-06', 1.897, 2.017, 2.310),
    ('2026-03-30', 1.848, 1.968, 2.226),
    ('2026-03-23', 1.801, 1.921, 2.164),
    ('2026-03-16', 1.691, 1.811, 1.973),
    ('2026-03-09', 1.629, 1.749, 1.847),
    ('2026-03-02', 1.541, 1.661, 1.681),
    ('2026-02-23', 1.504, 1.624, 1.627),
    ('2026-02-16', 1.519, 1.639, 1.685),
    ('2026-02-09', 1.494, 1.614, 1.631),
    ('2026-02-02', 1.499, 1.619, 1.636),
    ('2026-01-26', 1.476, 1.596, 1.622),
    ('2026-01-19', 1.469, 1.589, 1.583),
    ('2026-01-12', 1.464, 1.584, 1.594),
    ('2026-01-05', 1.448, 1.568, 1.582),
    ('2025-12-29', 1.448, 1.568, 1.582),
    ('2025-12-22', 1.476, 1.596, 1.604),
    ('2025-12-15', 1.518, 1.638, 1.652),
    ('2025-12-08', 1.558, 1.678, 1.672),
    ('2025-12-01', 1.568, 1.688, 1.711),
    ('2025-11-24', 1.581, 1.701, 1.724),
    ('2025-11-17', 1.564, 1.684, 1.704),
    ('2025-11-10', 1.543, 1.663, 1.706),
    ('2025-11-03', 1.557, 1.677, 1.663),
    ('2025-10-27', 1.538, 1.658, 1.609),
    ('2025-10-20', 1.550, 1.670, 1.652),
    ('2025-10-13', 1.547, 1.667, 1.637),
    ('2025-10-06', 1.558, 1.678, 1.669),
    ('2025-09-29', 1.534, 1.654, 1.638),
    ('2025-09-22', 1.534, 1.654, 1.628),
    ('2025-09-15', 1.532, 1.652, 1.633),
    ('2025-09-08', 1.549, 1.669, 1.638),
    ('2025-09-01', 1.537, 1.657, 1.624),
    ('2025-08-25', 1.541, 1.661, 1.664),
    ('2025-08-18', 1.541, 1.661, 1.634),
    ('2025-08-11', 1.534, 1.654, 1.642),
    ('2025-08-04', 1.538, 1.658, 1.676),
    ('2025-07-28', 1.523, 1.643, 1.644),
    ('2025-07-21', 1.550, 1.670, 1.636),
    ('2025-07-14', 1.550, 1.670, 1.675),
    ('2025-07-07', 1.534, 1.654, 1.647),
    ('2025-06-30', 1.570, 1.690, 1.686),
    ('2025-06-23', 1.552, 1.672, 1.667),
    ('2025-06-16', 1.582, 1.702, 1.656),
    ('2025-06-09', 1.496, 1.616, 1.570),
    ('2025-06-02', 1.525, 1.645, 1.574),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.530, 1.650, 1.660),  # estimated — Q1 2025 (annual avg 1.553/1.659)
    ('2024-07-01', 1.640, 1.760, 1.720),  # estimated — mid-2024 (annual avg 1.636/1.719)
    ('2024-01-08', 1.630, 1.750, 1.715),  # estimated — Jan 2024
    ('2023-07-03', 1.720, 1.840, 1.770),  # estimated — mid-2023 (annual avg 1.723/1.768)
    ('2023-01-02', 1.820, 1.940, 1.900),  # estimated — Jan 2023 (post-2022 descent)
    ('2022-09-26', 1.880, 2.000, 2.000),  # estimated — elevated post-peak period
    ('2022-06-06', 2.010, 2.130, 2.200),  # estimated — Ukraine war peak (all-time E95 high ~€2.11)
    ('2022-01-03', 1.620, 1.740, 1.730),  # estimated — pre-Ukraine Jan 2022 (2022 avg 1.798/1.926)
    ('2021-01-04', 1.350, 1.470, 1.380),  # estimated — COVID recovery (2021 avg 1.486/1.497)
    ('2020-05-04', 1.030, 1.150, 1.050),  # estimated — COVID low (all-time E95 low ~€1.01)
    ('2019-01-07', 1.360, 1.480, 1.420),  # estimated — pre-COVID baseline (2019 avg 1.391/1.437)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('belgium')
        print("Found existing Belgium sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Belgium sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='belgium', rows=100, cols=6)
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
    print(f'\n✅ Belgium sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre. EC Oil Bulletin national average.')
    print('NOTE: premium (Super Plus E5) estimated as regular + EUR 0.12; no official EC series.')
    print('NOTE: Belgium applies equal excise to petrol and diesel (€0.600/L each) — unusual in EU.')
    print('NOTE: Cliquetfisc mechanism auto-raises excise when crude falls, dampening price drops.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Belgium')

if __name__ == '__main__':
    main()
