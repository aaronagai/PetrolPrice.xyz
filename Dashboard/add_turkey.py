"""
add_turkey.py
Creates/overwrites the Turkey sheet in the Google Sheet.
Prices are national average retail pump prices in Turkish Lira (TRY/litre).

Turkey fuel pricing structure:
  Turkey is NOT an EU member. Fuel prices are set by the Energy Market
  Regulatory Authority (EPDK — Enerji Piyasası Düzenleme Kurumu) and
  update continuously based on crude oil prices and the TRY/USD rate.
  EPDK does not fix a single national price; retailers set prices within
  a regulated framework. Prices quoted here are national averages.

  Turkey has among the highest fuel tax burdens globally:
    - Özel Tüketim Vergisi (ÖTV): large fixed excise per litre, adjusted
      periodically (most recently raised in 2023 with inflation)
    - VAT (KDV) at 20% on the final retail price
    - Combined tax share: ~60–65% of pump price in 2025–2026

  Grades tracked:
    Kurşunsuz 95 (RON 95) — standard petrol ('regular')
    Kurşunsuz 98 (RON 98) — premium petrol; est. as regular + TRY 3.50
    Motorin (diesel)      — auto diesel; larger Hormuz spike than petrol

  NOTE: all values estimated from EPDK anchor points and linear
    interpolation — EPDK weekly tables are not publicly archived here.
    Confirmed anchors embedded in comments.

Turkey's TRY/USD rate context:
  2016: ~3 TRY/USD  |  2018 crisis: ~7 TRY/USD  |  2021: ~13 TRY/USD
  2022: ~18 TRY/USD |  2023: ~27 TRY/USD         |  2024: ~33 TRY/USD
  2025: ~38 TRY/USD |  2026: ~46 TRY/USD (based on 62.95 TRY at $1.37/L)

  Persistent TRY depreciation explains much of the TRY price rise, even
  when oil prices are stable. The sharp jump in late 2021–2022 reflects
  the Erdoğan interest-rate policy that sent TRY into freefall.

Key price events:
  2016-07-11: All-time gasoline low — TRY 4.31/L (EPDK min)
  2016-08-08: All-time diesel low — TRY 3.65/L (EPDK min)
  2018-08: TRY crisis (USD/TRY briefly 7+); gasoline spiked to ~8 TRY/L
  2021-12: TRY crash (USD/TRY ~18); gasoline exceeded 13 TRY/L by year-end
  2022: TRY continued weakening; gas rose from ~13 to ~25 TRY/L by year-end
  2023: Inflation surge; gas reached ~40 TRY/L by Dec 2023
  2026-03-23: Diesel all-time high — TRY 77.67/L (Hormuz crisis peak)
  2026-05-25: Gasoline all-time high — TRY 65.09/L (Hormuz crisis peak)

Currency: TRY (Turkish Lira) per litre.

Sources:
  GlobalPetrolPrices.com/Turkey (weekly; EPDK data; from Jun 2016)
  EPDK — Enerji Piyasası Düzenleme Kurumu (epdk.gov.tr)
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
# Turkey EPDK national average pump prices (TRY/litre).
# regular = Kurşunsuz 95 (RON 95); premium = est. as regular + TRY 3.50;
# diesel = Motorin standard auto diesel.
# ALL ROWS ESTIMATED — confirmed anchors noted in comments.
# Rows 0–52: recent 52-week period (Jun 2 2025 – Jun 1 2026), all estimated.
# Rows 53+: historical annual/quarterly estimates.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Jun 2026 — post-Hormuz easing; still elevated ────────────────────────
    ('2026-06-01', 62.95, 66.45, 65.26),  # ANCHOR — GPP confirmed; premium est.
    ('2026-05-25', 65.09, 68.59, 66.50),  # ANCHOR — gasoline all-time high (GPP)
    ('2026-05-18', 63.50, 67.00, 68.00),  # est
    ('2026-05-11', 64.00, 67.50, 69.50),  # est
    ('2026-05-04', 63.91, 67.41, 71.71),  # ANCHOR — GPP 1-month prior; diesel est. from same
    ('2026-04-27', 64.80, 68.30, 72.50),  # est
    ('2026-04-20', 64.40, 67.90, 73.50),  # est
    ('2026-04-13', 64.00, 67.50, 74.50),  # est
    ('2026-04-06', 63.50, 67.00, 75.50),  # est
    ('2026-03-30', 63.20, 66.70, 76.50),  # est
    ('2026-03-23', 62.50, 66.00, 77.67),  # ANCHOR — diesel all-time high (GPP); gas est.
    ('2026-03-16', 61.10, 64.60, 75.00),  # ANCHOR — GPP 3-month prior gas; diesel est.
    ('2026-03-09', 59.50, 63.00, 70.00),  # est — Hormuz spike building fast
    ('2026-03-02', 57.50, 61.00, 63.00),  # est — Hormuz crisis begins
    ('2026-02-23', 55.50, 59.00, 57.00),  # est
    ('2026-02-16', 54.20, 57.70, 55.50),  # est
    ('2026-02-09', 53.50, 57.00, 54.50),  # est
    ('2026-02-02', 53.00, 56.50, 53.80),  # est
    ('2026-01-26', 52.50, 56.00, 53.20),  # est
    ('2026-01-19', 52.10, 55.60, 52.80),  # est
    ('2026-01-12', 51.70, 55.20, 52.40),  # est
    ('2026-01-05', 51.30, 54.80, 52.00),  # est
    ('2025-12-29', 51.00, 54.50, 51.70),  # est
    ('2025-12-22', 50.80, 54.30, 51.40),  # est
    ('2025-12-15', 50.50, 54.00, 51.00),  # est
    ('2025-12-08', 50.20, 53.70, 50.60),  # est
    ('2025-12-01', 49.90, 53.40, 50.20),  # est
    ('2025-11-24', 49.60, 53.10, 49.90),  # est
    ('2025-11-17', 49.30, 52.80, 49.60),  # est
    ('2025-11-10', 49.00, 52.50, 49.30),  # est
    ('2025-11-03', 48.70, 52.20, 49.00),  # est
    ('2025-10-27', 48.40, 51.90, 48.70),  # est
    ('2025-10-20', 48.10, 51.60, 48.40),  # est
    ('2025-10-13', 47.80, 51.30, 48.10),  # est
    ('2025-10-06', 47.50, 51.00, 47.80),  # est
    ('2025-09-29', 47.20, 50.70, 47.50),  # est
    ('2025-09-22', 47.00, 50.50, 47.30),  # est
    ('2025-09-15', 46.80, 50.30, 47.10),  # est
    ('2025-09-08', 46.70, 50.20, 47.00),  # est
    ('2025-09-01', 46.50, 50.00, 46.80),  # est
    ('2025-08-25', 46.30, 49.80, 46.60),  # est
    ('2025-08-18', 46.20, 49.70, 46.50),  # est
    ('2025-08-11', 46.10, 49.60, 46.40),  # est
    ('2025-08-04', 46.00, 49.50, 46.20),  # est
    ('2025-07-28', 46.10, 49.60, 46.10),  # est
    ('2025-07-21', 46.20, 49.70, 46.00),  # est
    ('2025-07-14', 46.30, 49.80, 46.00),  # est
    ('2025-07-07', 46.40, 49.90, 46.10),  # est
    ('2025-06-30', 46.50, 50.00, 46.20),  # est
    ('2025-06-23', 46.60, 50.10, 46.30),  # est
    ('2025-06-16', 46.70, 50.20, 46.30),  # est
    ('2025-06-09', 46.80, 50.30, 46.20),  # est
    ('2025-06-02', 46.91, 50.41, 46.21),  # ANCHOR — GPP 1-year prior
    # ── Historical annual/quarterly estimates ─────────────────────────────────
    ('2025-01-06', 44.00, 47.50, 43.50),  # est — early 2025 (~TRY 42–46 range)
    ('2024-07-01', 41.50, 45.00, 41.00),  # est — mid-2024; TRY ~33/USD
    ('2024-01-08', 38.50, 42.00, 38.00),  # est — Jan 2024; TRY ~30/USD
    ('2023-07-03', 30.00, 33.50, 28.50),  # est — mid-2023; inflation surge
    ('2023-01-02', 25.00, 28.50, 23.00),  # est — Jan 2023; TRY ~18/USD
    ('2022-10-03', 22.00, 25.50, 20.50),  # est — post-Ukraine war peak; TRY collapsing
    ('2022-06-06', 21.50, 25.00, 19.50),  # est — energy price high + weak TRY
    ('2022-01-03', 12.50, 16.00, 11.00),  # est — pre-Ukraine; TRY ~14/USD
    ('2021-12-06', 14.00, 17.50, 12.50),  # est — TRY crash Dec 2021 (~18/USD briefly)
    ('2021-06-07',  9.00, 12.50,  8.00),  # est — oil recovery; TRY ~8.5/USD
    ('2021-01-04',  7.50, 11.00,  6.80),  # est — COVID recovery; TRY ~7.8/USD
    ('2020-06-01',  5.80,  9.30,  5.20),  # est — COVID low; oil collapsed
    ('2020-01-06',  6.80, 10.30,  6.20),  # est — pre-COVID
    ('2019-07-01',  6.50,  9.80,  5.90),  # est — mid-2019; TRY ~5.7/USD
    ('2019-01-07',  5.80,  9.30,  5.30),  # est
    ('2018-10-01',  7.80, 11.30,  7.00),  # est — post-TRY crisis peak; oil spike Oct 2018
    ('2018-08-13',  8.00, 11.50,  7.20),  # est — TRY crisis: USD/TRY briefly 7+; gas spiked
    ('2018-01-08',  5.40,  8.90,  4.90),  # est — pre-crisis; TRY ~3.8/USD
    ('2017-07-03',  4.80,  8.30,  4.20),  # est — stable; TRY ~3.5/USD
    ('2017-01-02',  4.60,  8.10,  3.90),  # est
    ('2016-08-08',  4.50,  8.00,  3.65),  # ANCHOR — diesel all-time low (GPP); gas est.
    ('2016-07-11',  4.31,  7.81,  3.70),  # ANCHOR — gasoline all-time low (GPP); diesel est.
]

# ALL rows estimated (yellow). Confirmed GPP anchors: Jul 11 2016 (gas min),
# Aug 8 2016 (diesel min), Jun 2 2025 (1y ago), Mar 16 2026 (3m ago gas),
# Mar 23 2026 (diesel max), May 4 2026 (1m ago), May 25 2026 (gas max),
# Jun 1 2026 (current). All other rows are interpolated.
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('turkey')
        print("Found existing Turkey sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Turkey sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='turkey', rows=120, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Turkey sheet written — {len(ROWS)} rows + header.')
    print(f'   0 confirmed rows; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: TRY/litre. EPDK national average pump price (weekly).')
    print('NOTE: premium (RON 98) estimated as regular + TRY 3.50 throughout.')
    print('NOTE: All weekly values estimated from GPP anchor points.')
    print('NOTE: Diesel spike Mar 2026 (peak 77.67) larger than gasoline (peak 65.09).')
    print('Sources: GlobalPetrolPrices.com/Turkey | EPDK (epdk.gov.tr)')

if __name__ == '__main__':
    main()
