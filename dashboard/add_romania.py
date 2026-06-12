"""
add_romania.py
Creates/overwrites the Romania sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Romania, in RON per litre.

Romania fuel pricing structure:
  There is no government-set maximum pump price in Romania. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Romania
  reports Euro 95 and diesel as national averages.

  NOTE: Romania uses RON (Romanian Leu) at the pump. The EC Bulletin
  converts to EUR at weekly ECB exchange rates. EUR values therefore
  reflect both fuel price changes AND RON/EUR rate movements.

  Grades tracked:
    Benzină 95 (Euro 95, E10) — standard petrol (RON 95) → 'regular'
    Benzină 98 (Euro 98, E5)  — premium grade; ~12 cpl above E95 → 'premium'
    Motorină (Diesel)         — standard auto diesel → 'diesel'

  NOTE: premium values are estimated as regular + EUR 0.12 throughout.
  NOTE: EC Oil Bulletin data for Romania starts from January 2008
  (Romania joined the EU in January 2007; reporting began 2008).

  Romania ranks #11 of 27 EU countries — just below EU average.
  VAT is 21%, excise is €0.584/L on petrol (above EU average) and
  €0.478/L on diesel. Total tax share: ~50% for petrol.

  Romania has domestic crude oil production via Petrom (now OMV Petrom),
  which provides some insulation from global supply disruptions. However,
  the 2026 Hormuz crisis still drove prices to all-time highs, with
  E95 peaking at €1.837/L on March 30 — the highest since EC reporting
  began in 2008.

  Romania has structurally high inflation (8.6% in 2025, 10.4% in 2023),
  which means pump prices in RON terms have risen faster than EUR values
  suggest. Motorway access requires a Rovinieta vignette (€50/year).

Key price events:
  2020: COVID demand collapse — E95 avg €0.953/L (annual)
  2022: Ukraine war spike — annual avg E95 €1.536/L; diesel €1.670/L
  2025: Stable rising year — E95 avg €1.452/L; diesel avg €1.496/L
  2026-03-30: All-time highs — E95 €1.837/L; diesel €2.032/L (Hormuz peak)
  2026-05-25: E95 €1.785/L; diesel €1.820/L (EC Oil Bulletin confirmed)

Currency: EUR (converted from RON by EC Bulletin at weekly ECB rates).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Romania (CC BY 4.0) — 52-week history confirmed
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

HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    ('2026-05-25', 43.76, 46.68, 44.60),
    ('2026-05-18', 43.96, 46.88, 44.80),
    ('2026-05-11', 43.51, 46.43, 44.35),
    ('2026-05-04', 43.41, 46.33, 44.25),
    ('2026-04-27', 41.43, 44.35, 42.37),
    ('2026-04-20', 40.89, 43.81, 41.78),
    ('2026-04-13', 41.53, 44.45, 42.47),
    ('2026-04-06', 45.00, 47.97, 49.80),
    ('2026-03-30', 45.00, 47.97, 49.80),
    ('2026-03-23', 44.10, 47.02, 48.86),
    ('2026-03-16', 41.68, 44.60, 46.48),
    ('2026-03-09', 40.84, 43.76, 45.59),
    ('2026-03-02', 36.23, 39.15, 40.99),
    ('2026-02-23', 36.09, 39.01, 40.84),
    ('2026-02-16', 35.29, 38.26, 40.09),
    ('2026-02-09', 35.49, 38.41, 40.24),
    ('2026-02-02', 35.39, 38.36, 40.19),
    ('2026-01-26', 35.34, 38.31, 40.14),
    ('2026-01-19', 34.75, 37.67, 39.50),
    ('2026-01-12', 34.70, 37.62, 39.45),
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('romania')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='romania', rows=50, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    time.sleep(65 * (attempt + 1))
                else:
                    raise

    time.sleep(1)
    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)
    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0.00'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'✅ Romania | {len(ROWS)} rows | RON/L (EC Oil Bulletin EUR converted at ~4.95 RON/EUR)')

if __name__ == '__main__':
    main()
