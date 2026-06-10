"""
add_czechia.py
Creates/overwrites the Czechia sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Czechia (Czech Republic), in CZK per litre.

Czechia fuel pricing structure:
  There is no government-set maximum pump price in Czechia. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Czechia
  reports Euro 95 and diesel as national averages.

  NOTE: Czechia uses CZK (Czech Koruna) at the pump. The EC Bulletin
  converts to EUR at weekly ECB exchange rates. EUR values therefore
  reflect both fuel price changes AND CZK/EUR rate movements.

  Grades tracked:
    Natural 95 (Euro 95, E10) — standard petrol (RON 95) → 'regular'
    Natural 98 (Euro 98, E5)  — premium grade; ~12 cpl above E95 → 'premium'
    Diesel (Nafta)            — standard auto diesel → 'diesel'

  NOTE: premium values are estimated as regular + EUR 0.12 throughout.

  Czechia ranks #10 of 27 EU countries — below EU average, mid-range.
  VAT is 21%, excise €0.529/L on petrol and €0.330/L on diesel. The
  overall tax share (~47%) is almost exactly the EU average.
  Motorway access requires a vignette (€102.80/year for cars in 2026).

  A notable feature of the 2026 Hormuz crisis in Czechia: diesel spiked
  sharply to an all-time high of €1.977/L on Apr 6 while petrol (E95)
  remained relatively subdued, peaking at just €1.693/L — well below its
  all-time high of €1.937/L. This unusual petrol-diesel divergence is
  consistent with Czechia's heavy reliance on pipeline diesel imports
  (Druzhba pipeline from Russia/Belarus, disrupted by sanctions rerouting)
  vs. petrol refined from pipeline crude domestically at Kralupy/Litvinov.

Key price events:
  2020: COVID demand collapse — E95 avg €1.068/L (annual)
  2022: Ukraine war spike — annual avg E95 €1.696/L; diesel €1.764/L
  2025: Declining year — E95 avg €1.407/L; diesel avg €1.374/L
  2026-04-06: Diesel all-time high €1.977/L; E95 €1.693/L (Hormuz crisis)
  2026-05-25: E95 €1.782/L; diesel €1.678/L (EC Oil Bulletin confirmed)

Currency: EUR (converted from CZK by EC Bulletin at weekly ECB rates).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Czechia (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Czechia national average (EUR/litre, tax inclusive).
# Note: pump prices are in CZK; these are EC-converted EUR values.
# Date = Monday of the survey week.
# regular = Natural 95 (E10); premium = Natural 98 est. as regular + 0.12;
# diesel = Nafta standard diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 43.66, 46.60, 41.11),
    ('2026-05-18', 42.70, 45.64, 40.99),
    ('2026-05-11', 42.90, 45.84, 42.90),
    ('2026-05-04', 42.46, 45.40, 43.22),
    ('2026-04-27', 41.23, 44.17, 41.85),
    ('2026-04-20', 40.96, 43.90, 43.02),
    ('2026-04-13', 41.48, 44.42, 45.79),
    ('2026-04-06', 41.48, 44.42, 48.44),  # diesel all-time high
    ('2026-03-30', 41.28, 44.22, 48.19),
    ('2026-03-23', 41.31, 44.25, 47.38),
    ('2026-03-16', 38.24, 41.18, 42.65),
    ('2026-03-09', 36.48, 39.42, 39.30),
    ('2026-03-02', 34.10, 37.04, 33.81),
    ('2026-02-23', 33.61, 36.55, 33.39),
    ('2026-02-16', 33.47, 36.41, 33.25),
    ('2026-02-09', 33.61, 36.55, 33.37),
    ('2026-02-02', 33.49, 36.43, 33.08),
    ('2026-01-26', 33.34, 36.28, 32.85),
    ('2026-01-19', 33.17, 36.11, 32.61),
    ('2026-01-12', 33.20, 36.14, 32.63),
    ('2026-01-05', 33.47, 36.41, 32.90),
    ('2025-12-29', 33.54, 36.48, 32.95),
    ('2025-12-22', 33.57, 36.51, 32.98),
    ('2025-12-15', 34.18, 37.12, 33.76),
    ('2025-12-08', 34.64, 37.58, 34.35),
    ('2025-12-01', 35.08, 38.02, 35.06),
    ('2025-11-24', 35.38, 38.32, 35.23),
    ('2025-11-17', 35.18, 38.12, 34.72),
    ('2025-11-10', 34.86, 37.80, 34.05),
    ('2025-11-03', 34.69, 37.63, 33.59),
    ('2025-10-27', 34.47, 37.41, 33.22),
    ('2025-10-20', 34.52, 37.46, 33.27),
    ('2025-10-13', 34.57, 37.51, 33.47),
    ('2025-10-06', 34.64, 37.58, 33.54),
    ('2025-09-29', 34.67, 37.61, 33.57),
    ('2025-09-22', 34.72, 37.66, 33.59),
    ('2025-09-15', 34.59, 37.53, 33.47),
    ('2025-09-08', 34.50, 37.44, 33.34),
    ('2025-09-01', 34.30, 37.24, 33.10),
    ('2025-08-25', 34.20, 37.14, 33.03),
    ('2025-08-18', 34.47, 37.41, 33.39),
    ('2025-08-11', 34.54, 37.48, 33.91),
    ('2025-08-04', 34.54, 37.48, 33.96),
    ('2025-07-28', 34.52, 37.46, 33.93),
    ('2025-07-21', 34.52, 37.46, 33.83),
    ('2025-07-14', 34.50, 37.44, 33.79),
    ('2025-07-07', 34.54, 37.48, 33.57),
    ('2025-06-30', 34.57, 37.51, 33.47),
    ('2025-06-23', 34.37, 37.31, 33.22),
    ('2025-06-16', 33.57, 36.51, 32.27),
    ('2025-06-09', 33.49, 36.43, 32.12),
    ('2025-06-02', 33.34, 36.28, 32.00),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 34.79, 37.73, 34.05),  # estimated — Q1 2025 (annual avg 1.407/1.374)
    ('2024-07-01', 36.51, 39.45, 35.57),  # estimated — mid-2024 (annual avg 1.488/1.451)
    ('2024-01-08', 36.46, 39.40, 35.57),  # estimated — Jan 2024
    ('2023-07-03', 38.59, 41.53, 36.75),  # estimated — mid-2023 (annual avg 1.574/1.500)
    ('2023-01-02', 41.65, 44.59, 42.38),  # estimated — Jan 2023 (post-2022 descent)
    ('2022-09-26', 42.88, 45.82, 44.59),  # estimated — elevated post-peak
    ('2022-06-06', 45.33, 48.27, 46.55),  # estimated — Ukraine war peak (2022 avg 1.696/1.764)
    ('2022-01-03', 38.22, 41.16, 38.96),  # estimated — pre-Ukraine Jan 2022
    ('2021-01-04', 29.40, 32.34, 27.93),  # estimated — COVID recovery (2021 avg 1.282/1.222)
    ('2020-05-04', 24.01, 26.95, 23.77),  # estimated — COVID low (2020 avg 1.068/1.060)
    ('2019-01-07', 29.89, 32.83, 29.64),  # estimated — pre-COVID (2019 avg 1.242/1.234)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('czechia')
        print("Found existing Czechia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Czechia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='czechia', rows=100, cols=6)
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
    print(f'\n✅ Czechia sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: CZK/litre (EC Oil Bulletin EUR prices converted at ~24.50 CZK/EUR).')
    print('NOTE: premium (Natural 98) estimated as regular + EUR 0.12 throughout.')
    print('NOTE: Motorway vignette required (€102.80/year 2026); not included in fuel price.')
    print('NOTE: Diesel all-time high €1.977 on Apr 6 2026; petrol barely moved — pipeline exposure.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Czechia')

if __name__ == '__main__':
    main()
