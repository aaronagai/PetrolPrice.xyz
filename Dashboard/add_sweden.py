"""
add_sweden.py
Creates/overwrites the Sweden sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Sweden, in SEK per litre.

Sweden fuel pricing structure:
  There is no government-set maximum pump price in Sweden. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Sweden
  reports Euro 95 and diesel as national averages.

  NOTE: Sweden uses SEK (Swedish Krona) at the pump. The EC Bulletin
  converts to EUR at weekly ECB exchange rates. EUR values therefore
  reflect both fuel price changes AND SEK/EUR rate movements. A weakening
  SEK inflates EUR-denominated prices even if pump prices are stable.

  Grades tracked:
    Euro 95 (E10) — standard petrol (RON 95); dominant grade → 'regular'
    Euro 98 (E5)  — premium grade; ~10 EUR ct/L above E95 → 'premium'
    Diesel        — standard auto diesel → 'diesel'

  NOTE: premium values are estimated as regular + EUR 0.10 throughout.

  Sweden ranks #9 of 27 EU countries — below EU average for petrol but
  slightly above for diesel. Tax share is 41.1% (below EU avg 47.3%),
  with relatively low excise (€0.368/L petrol) but 25% VAT.

  A distinctive feature is Sweden's high CO2 tax on diesel, which pushes
  diesel prices well above petrol — the opposite of most EU countries.
  This is deliberate environmental policy. In 2022, Sweden's diesel avg
  (€2.296/L) was one of the highest in the EU while petrol (€1.939/L)
  was more moderate. No temporary relief measures were introduced.

  Stockholm and Gothenburg levy congestion charges (up to €4/day and
  €2/day respectively for peak-hour city centre access); these are
  separate from fuel prices.

Key price events:
  2020: COVID demand collapse — E95 fell to ~€1.20/L; diesel ~€1.25/L
  2022: Ukraine war spike — no tax relief; diesel peaked ~€2.50+/L;
        annual avg diesel €2.296 — one of highest in EU
  2023: Diesel declined sharply; annual avg €2.023/L
  2024: Continued decline; E95 and diesel converged (~€1.576 each)
  2025: Stable declining year — E95 avg €1.435/L; diesel avg €1.509/L
  2026-03-23: Diesel Hormuz spike peak — €2.245/L; E95 €1.775/L
  2026-04-06: Diesel €2.200/L; E95 €1.747/L
  2026-05-25: E95 €1.741/L; diesel €1.942/L (EC Oil Bulletin confirmed)

Currency: EUR (converted from SEK by EC Bulletin at weekly ECB rates).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Sweden (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Sweden national average (EUR/litre, tax inclusive).
# Note: pump prices are in SEK; these are EC-converted EUR values.
# Date = Monday of the survey week.
# regular = Euro 95 (E10); premium = Euro 98 est. as regular + 0.10;
# diesel = standard diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 19.50, 20.62, 21.75),
    ('2026-05-18', 19.22, 20.34, 21.24),
    ('2026-05-11', 18.79, 19.91, 21.12),
    ('2026-05-04', 19.51, 20.63, 22.99),
    ('2026-04-27', 19.71, 20.83, 22.48),
    ('2026-04-20', 19.22, 20.34, 22.59),
    ('2026-04-13', 19.17, 20.29, 23.84),
    ('2026-04-06', 19.57, 20.69, 24.64),
    ('2026-03-30', 19.17, 20.29, 24.07),
    ('2026-03-23', 19.88, 21.00, 25.14),  # diesel 2026 peak
    ('2026-03-16', 18.54, 19.66, 22.27),
    ('2026-03-09', 16.93, 18.05, 19.97),
    ('2026-03-02', 16.09, 17.21, 17.68),
    ('2026-02-23', 16.06, 17.18, 17.60),
    ('2026-02-16', 15.93, 17.05, 17.14),
    ('2026-02-09', 15.58, 16.70, 16.77),
    ('2026-02-02', 15.86, 16.98, 17.14),
    ('2026-01-26', 15.71, 16.83, 17.21),
    ('2026-01-19', 15.47, 16.59, 16.84),
    ('2026-01-12', 15.51, 16.63, 16.69),
    ('2026-01-05', 15.39, 16.51, 16.48),
    ('2025-12-29', 15.34, 16.46, 16.41),
    ('2025-12-22', 15.19, 16.31, 16.36),
    ('2025-12-15', 15.37, 16.49, 16.83),
    ('2025-12-08', 15.71, 16.83, 16.79),
    ('2025-12-01', 15.85, 16.97, 17.04),
    ('2025-11-24', 16.02, 17.14, 18.00),
    ('2025-11-17', 16.31, 17.43, 17.53),
    ('2025-11-10', 16.12, 17.24, 17.57),
    ('2025-11-03', 16.06, 17.18, 17.36),
    ('2025-10-27', 16.27, 17.39, 17.17),
    ('2025-10-20', 16.12, 17.24, 16.51),
    ('2025-10-13', 16.13, 17.25, 16.67),
    ('2025-10-06', 15.94, 17.06, 16.53),
    ('2025-09-29', 16.11, 17.23, 17.09),
    ('2025-09-22', 16.07, 17.19, 16.72),
    ('2025-09-15', 16.18, 17.30, 16.74),
    ('2025-09-08', 16.25, 17.37, 16.89),
    ('2025-09-01', 16.09, 17.21, 16.68),
    ('2025-08-25', 16.03, 17.15, 16.56),
    ('2025-08-18', 15.74, 16.86, 16.22),
    ('2025-08-11', 15.75, 16.87, 16.37),
    ('2025-08-04', 16.03, 17.15, 16.92),
    ('2025-07-28', 15.79, 16.91, 16.98),
    ('2025-07-21', 15.89, 17.01, 17.16),
    ('2025-07-14', 15.71, 16.83, 16.89),
    ('2025-07-07', 15.67, 16.79, 16.73),
    ('2025-06-30', 16.03, 17.15, 16.95),
    ('2025-06-23', 16.15, 17.27, 17.02),
    ('2025-06-16', 16.20, 17.32, 16.48),
    ('2025-06-09', 15.86, 16.98, 16.00),
    ('2025-06-02', 16.00, 17.12, 16.14),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 16.24, 17.36, 17.02),  # estimated — Q1 2025 (annual avg 1.435/1.509)
    ('2024-07-01', 17.64, 18.76, 17.64),  # estimated — mid-2024 (annual avg 1.576/1.576)
    ('2024-01-08', 17.70, 18.82, 17.70),  # estimated — Jan 2024
    ('2023-07-03', 19.49, 20.61, 22.68),  # estimated — mid-2023 (annual avg 1.740/2.023)
    ('2023-01-02', 20.61, 21.73, 24.64),  # estimated — Jan 2023; diesel still very elevated
    ('2022-09-26', 22.40, 23.52, 27.44),  # estimated — no relief measures; diesel extremely high
    ('2022-06-06', 23.52, 24.64, 27.78),  # estimated — Ukraine war peak (2022 avg 1.939/2.296)
    ('2022-01-03', 20.72, 21.84, 24.08),  # estimated — pre-Ukraine Jan 2022; diesel already high
    ('2021-01-04', 16.80, 17.92, 17.47),  # estimated — COVID recovery (2021 avg 1.610/1.677)
    ('2020-05-04', 13.44, 14.56, 14.00),  # estimated — COVID low (2020 avg 1.349/1.377)
    ('2019-01-07', 16.35, 17.47, 16.69),  # estimated — pre-COVID (2019 avg 1.482/1.511)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('sweden')
        print("Found existing Sweden sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Sweden sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='sweden', rows=100, cols=6)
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
    print(f'\n✅ Sweden sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: SEK/litre (EC Oil Bulletin EUR prices converted at ~11.20 SEK/EUR).')
    print('NOTE: premium (Euro 98) estimated as regular + EUR 0.10 throughout.')
    print('NOTE: Sweden diesel structurally expensive vs petrol due to high CO2 tax.')
    print('NOTE: No relief measures during 2022 or 2026 crises — full tax load maintained.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Sweden')

if __name__ == '__main__':
    main()
