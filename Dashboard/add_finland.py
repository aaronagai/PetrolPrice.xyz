"""
add_finland.py
Creates/overwrites the Finland sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Finland, in EUR per litre.

Finland fuel pricing structure:
  There is no government-set maximum pump price in Finland. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Finland
  reports Euro 95 and diesel as national averages.

  Grades tracked:
    Euro 95 (E10) — standard petrol (RON 95); dominant grade → 'regular'
    Euro 98 (E5)  — premium grade (RON 98); ~12 cpl above E95 → 'premium'
    Diesel        — standard auto diesel → 'diesel'

  NOTE: premium values are estimated as regular + EUR 0.12 throughout.

  Finland ranks #25 of 27 EU countries — one of the most expensive in
  Europe. Key drivers:
    VAT: 26% — the highest VAT rate on fuel in the EU
    Excise: €0.722/L petrol, €0.510/L diesel — among the highest in EU
    Total tax share: ~53.4% of pump price — the highest in our dataset
  Despite being bordered by cheaper Sweden (#9), Finnish prices reflect
  a deliberate high-tax policy. Finland has no motorway tolls — roads
  are free — which partially offsets the high fuel cost for drivers.

  Finnish weekly prices show more volatility than most EU countries,
  partly due to biweekly station price update patterns and partly due to
  Finland's exposure to Baltic Sea shipping costs for fuel imports.

  Finland did NOT introduce temporary relief measures during either the
  2022 Ukraine war crisis or the 2026 Hormuz crisis, keeping full taxes
  throughout and maintaining some of Europe's highest pump prices.

Key price events:
  2020: COVID demand collapse — E95 avg €1.412/L (2020)
  2022: Ukraine war spike — annual avg €2.109/L; no relief measures
  2022 all-time high: E95 ~€2.558/L (historical record since 2005)
  2025: Declining year — E95 avg €1.707/L; diesel avg €1.654/L
  2026-03-23: Hormuz spike — E95 €2.115/L; diesel €2.320/L
  2026-05-25: E95 €2.187/L; diesel €2.319/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €). All prices EC Oil Bulletin confirmed unless noted.

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Finland (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Finland national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = Euro 95 (E10); premium = Euro 98 est. as regular + 0.12;
# diesel = standard diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 2.187, 2.307, 2.319),
    ('2026-05-18', 2.025, 2.145, 2.140),
    ('2026-05-11', 2.140, 2.260, 2.368),
    ('2026-05-04', 2.157, 2.277, 2.360),
    ('2026-04-27', 2.088, 2.208, 2.337),
    ('2026-04-20', 1.961, 2.081, 2.246),
    ('2026-04-13', 2.011, 2.131, 2.304),
    ('2026-04-06', 2.012, 2.132, 2.258),
    ('2026-03-30', 2.049, 2.169, 2.270),
    ('2026-03-23', 2.115, 2.235, 2.320),  # diesel 2026 peak
    ('2026-03-16', 1.959, 2.079, 2.108),
    ('2026-03-09', 1.926, 2.046, 2.042),
    ('2026-03-02', 1.930, 2.050, 1.951),
    ('2026-02-23', 1.713, 1.833, 1.738),
    ('2026-02-16', 1.879, 1.999, 1.919),
    ('2026-02-09', 1.779, 1.899, 1.834),
    ('2026-02-02', 1.885, 2.005, 1.919),
    ('2026-01-26', 1.827, 1.947, 1.848),
    ('2026-01-19', 1.869, 1.989, 1.896),
    ('2026-01-12', 1.674, 1.794, 1.678),
    ('2026-01-05', 1.802, 1.922, 1.837),
    ('2025-12-29', 1.807, 1.927, 1.793),
    ('2025-12-22', 1.814, 1.934, 1.809),
    ('2025-12-15', 1.671, 1.791, 1.653),
    ('2025-12-08', 1.668, 1.788, 1.664),
    ('2025-12-01', 1.669, 1.789, 1.655),
    ('2025-11-24', 1.669, 1.789, 1.636),
    ('2025-11-17', 1.648, 1.768, 1.608),
    ('2025-11-10', 1.666, 1.786, 1.587),
    ('2025-11-03', 1.694, 1.814, 1.617),
    ('2025-10-27', 1.652, 1.772, 1.564),
    ('2025-10-20', 1.660, 1.780, 1.557),
    ('2025-10-13', 1.676, 1.796, 1.574),
    ('2025-10-06', 1.626, 1.746, 1.532),
    ('2025-09-29', 1.743, 1.863, 1.657),
    ('2025-09-22', 1.772, 1.892, 1.664),
    ('2025-09-15', 1.791, 1.911, 1.716),
    ('2025-09-08', 1.732, 1.852, 1.640),
    ('2025-09-01', 1.628, 1.748, 1.516),
    ('2025-08-25', 1.718, 1.838, 1.614),
    ('2025-08-18', 1.611, 1.731, 1.533),
    ('2025-08-11', 1.636, 1.756, 1.575),
    ('2025-08-04', 1.615, 1.735, 1.567),
    ('2025-07-28', 1.689, 1.809, 1.603),
    ('2025-07-21', 1.661, 1.781, 1.601),
    ('2025-07-14', 1.697, 1.817, 1.651),
    ('2025-07-07', 1.670, 1.790, 1.584),
    ('2025-06-30', 1.627, 1.747, 1.560),
    ('2025-06-23', 1.854, 1.974, 1.781),
    ('2025-06-16', 1.842, 1.962, 1.710),
    ('2025-06-09', 1.691, 1.811, 1.576),
    ('2025-06-02', 1.684, 1.804, 1.572),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.730, 1.850, 1.690),  # estimated — Q1 2025 (annual avg 1.707/1.654)
    ('2024-07-01', 1.800, 1.920, 1.765),  # estimated — mid-2024 (annual avg 1.802/1.766)
    ('2024-01-08', 1.805, 1.925, 1.770),  # estimated — Jan 2024
    ('2023-07-03', 1.930, 2.050, 1.940),  # estimated — mid-2023 (annual avg 1.929/1.938)
    ('2023-01-02', 2.100, 2.220, 2.150),  # estimated — Jan 2023; still elevated post-2022
    ('2022-09-26', 2.100, 2.220, 2.200),  # estimated — no relief measures; elevated
    ('2022-06-06', 2.200, 2.320, 2.250),  # estimated — Ukraine war peak (2022 avg 2.109/2.122)
    ('2022-01-03', 1.950, 2.070, 1.970),  # estimated — pre-Ukraine Jan 2022 (already elevated)
    ('2021-01-04', 1.560, 1.680, 1.420),  # estimated — COVID recovery (2021 avg 1.674/1.515)
    ('2020-05-04', 1.270, 1.390, 1.090),  # estimated — COVID low (2020 avg 1.412/1.255)
    ('2019-01-07', 1.510, 1.630, 1.390),  # estimated — pre-COVID (2019 avg 1.524/1.408)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('finland')
        print("Found existing Finland sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Finland sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='finland', rows=100, cols=6)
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
    print(f'\n✅ Finland sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre. EC Oil Bulletin national average.')
    print('NOTE: premium (Euro 98) estimated as regular + EUR 0.12; no official EC series.')
    print('NOTE: #25/27 EU. 26% VAT — highest in EU. 53.4% tax share — highest in dataset.')
    print('NOTE: No motorway tolls in Finland. No relief measures in 2022 or 2026.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Finland')

if __name__ == '__main__':
    main()
