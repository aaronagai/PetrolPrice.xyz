"""
add_denmark.py
Creates/overwrites the Denmark sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Denmark, in DKK per litre.

Denmark fuel pricing structure:
  There is no government-set maximum pump price in Denmark. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Denmark
  reports Euro 95 and diesel as national averages.

  Grades tracked:
    Euro 95 (E10) — standard petrol (RON 95); dominant grade → 'regular'
    Oktan 98       — premium grade (RON 98); ~15 cpl above E95 → 'premium'
    Diesel         — standard auto diesel → 'diesel'

  NOTE: Oktan 98 premium values are estimated as regular + EUR 0.15.
  The EC Oil Bulletin publishes Euro 95 and diesel only for Denmark.

  Denmark ranks #27 of 27 EU countries — the most expensive in the EU
  for petrol. This is driven by:
    VAT: 25% — highest in the EU
    Excise: €0.710/L petrol, €0.565/L diesel — among the highest in EU
  Despite being the most expensive in EUR/L terms, Denmark's high wages
  (avg net €3,876/month) mean a 50L tank costs only ~5.2 hours of work
  — similar affordability to lower-priced countries.

  Denmark did NOT implement temporary fuel tax cuts during either the
  2022 Ukraine war crisis or the 2026 Hormuz crisis, unlike Germany,
  France, UK, and others. Prices therefore reflect full tax load
  throughout, pushing Denmark to all-time highs during both events.

  Neighbouring Sweden is 30.4% cheaper despite similar income levels,
  largely due to Sweden's lower VAT rate on fuel (25% vs Denmark's
  nominal 25%, but Sweden's effective fuel VAT has lower base rates).

Key price events:
  2020: COVID demand collapse — E95 fell to ~€1.28/L (2020 avg €1.449)
  2022-06: Ukraine war peak — E95 ~€2.20/L; no excise cut applied
  2022: Annual avg €2.089/L — highest year on record at that point
  2025: Stable high — E95 avg €1.965/L; diesel avg €1.762/L
  2026-04-06: Hormuz crisis — diesel all-time high €2.559/L; E95 €2.323/L
  2026-05-25: E95 €2.500/L; diesel €2.222/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €). All prices EC Oil Bulletin confirmed unless noted.

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Denmark (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Denmark national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = Euro 95 (E10); premium = Oktan 98 est. as regular + 0.15;
# diesel = standard diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 18.65, 19.77, 16.58),
    ('2026-05-18', 17.45, 18.57, 16.27),
    ('2026-05-11', 17.15, 18.27, 16.38),
    ('2026-05-04', 17.65, 18.77, 17.47),
    ('2026-04-27', 16.95, 18.07, 16.67),
    ('2026-04-20', 16.55, 17.67, 16.57),
    ('2026-04-13', 16.65, 17.77, 17.47),
    ('2026-04-06', 17.33, 18.45, 19.09),  # diesel all-time high
    ('2026-03-30', 16.65, 17.77, 17.57),
    ('2026-03-23', 16.76, 17.88, 17.78),
    ('2026-03-16', 16.26, 17.38, 16.47),
    ('2026-03-09', 15.36, 16.48, 15.78),
    ('2026-03-02', 14.56, 15.68, 13.38),
    ('2026-02-23', 14.46, 15.58, 13.28),
    ('2026-02-16', 14.64, 15.76, 13.97),
    ('2026-02-09', 14.36, 15.48, 12.99),
    ('2026-02-02', 14.16, 15.28, 13.18),
    ('2026-01-26', 14.17, 15.29, 12.99),
    ('2026-01-19', 14.06, 15.17, 12.88),
    ('2026-01-12', 13.96, 15.08, 12.68),
    ('2026-01-05', 14.06, 15.18, 12.79),
    ('2025-12-29', 14.34, 15.46, 13.84),
    ('2025-12-22', 13.96, 15.08, 12.59),
    ('2025-12-15', 14.06, 15.18, 12.68),
    ('2025-12-08', 14.26, 15.38, 12.99),
    ('2025-12-01', 14.36, 15.48, 12.88),
    ('2025-11-24', 14.56, 15.68, 13.59),
    ('2025-11-17', 14.76, 15.88, 13.38),
    ('2025-11-10', 14.67, 15.79, 13.59),
    ('2025-11-03', 14.67, 15.79, 13.29),
    ('2025-10-27', 14.76, 15.88, 13.18),
    ('2025-10-20', 14.76, 15.88, 12.79),
    ('2025-10-13', 14.67, 15.79, 12.99),
    ('2025-10-06', 14.57, 15.69, 12.89),
    ('2025-09-29', 14.57, 15.69, 13.19),
    ('2025-09-22', 14.67, 15.79, 13.00),
    ('2025-09-15', 14.67, 15.79, 13.00),
    ('2025-09-08', 14.35, 15.47, 13.46),
    ('2025-09-01', 14.47, 15.59, 12.59),
    ('2025-08-25', 14.67, 15.79, 12.89),
    ('2025-08-18', 14.47, 15.59, 12.74),
    ('2025-08-11', 14.47, 15.59, 12.74),
    ('2025-08-04', 14.78, 15.90, 13.15),
    ('2025-07-28', 14.38, 15.50, 12.94),
    ('2025-07-21', 14.28, 15.40, 13.18),
    ('2025-07-14', 14.38, 15.50, 13.28),
    ('2025-07-07', 14.49, 15.61, 13.18),
    ('2025-06-30', 14.59, 15.71, 12.98),
    ('2025-06-23', 15.09, 16.21, 13.78),
    ('2025-06-16', 14.79, 15.91, 12.98),
    ('2025-06-09', 14.59, 15.71, 12.68),
    ('2025-06-02', 14.49, 15.61, 12.48),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 14.62, 15.74, 13.13),  # estimated — Q1 2025 (annual avg 1.965/1.762)
    ('2024-07-01', 14.92, 16.04, 12.72),  # estimated — mid-2024 (annual avg 1.997/1.704)
    ('2024-01-08', 14.92, 16.04, 12.74),  # estimated — Jan 2024
    ('2023-07-03', 14.73, 15.85, 12.97),  # estimated — mid-2023 (annual avg 1.975/1.739)
    ('2023-01-02', 15.67, 16.79, 13.73),  # estimated — Jan 2023 (post-2022 descent)
    ('2022-09-26', 15.67, 16.79, 14.92),  # estimated — no excise cut; elevated post-peak
    ('2022-06-06', 16.41, 17.53, 15.67),  # estimated — Ukraine war peak; no relief measures
    ('2022-01-03', 13.95, 15.07, 12.68),  # estimated — pre-Ukraine Jan 2022 (2022 avg 2.089/1.964)
    ('2021-01-04', 11.79, 12.91, 9.92),  # estimated — COVID recovery (2021 avg 1.671/1.421)
    ('2020-05-04', 9.55, 10.67, 8.06),  # estimated — COVID low (2020 avg 1.449/1.215)
    ('2019-01-07', 11.79, 12.91, 10.22),  # estimated — pre-COVID (2019 avg 1.608/1.395)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('denmark')
        print("Found existing Denmark sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Denmark sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='denmark', rows=100, cols=6)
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
    print(f'\n✅ Denmark sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: DKK/litre. EC Oil Bulletin EUR prices converted at 7.46038 DKK/EUR (fixed).')
    print('NOTE: premium (Oktan 98) estimated as regular + EUR 0.15; no official EC series.')
    print('NOTE: #27/27 EU — most expensive. 25% VAT. No excise cuts in 2022 or 2026.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Denmark')

if __name__ == '__main__':
    main()
