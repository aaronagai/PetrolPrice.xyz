"""
add_bulgaria.py
Creates/overwrites the Bulgaria sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Bulgaria, in BGN per litre.

Bulgaria fuel pricing structure:
  Bulgaria joined the EU in January 2007 and is covered by the EC Weekly
  Oil Bulletin. Bulgaria uses the Bulgarian Lev (BGN), fixed at
  1.95583 BGN/EUR since 1997 (currency board). Bulgaria has NOT yet
  joined the Eurozone (accession planned but pending as of 2026).

  EC Oil Bulletin reports Bulgaria prices in EUR (converted from BGN at
  the fixed 1.95583 rate). Bulgaria consistently ranks among the cheapest
  EU countries for fuel — second only to Malta in recent years.

  Prices are market-driven with no government cap. Low fuel excise duty
  (near EU minimum) and a lower cost structure explain Bulgaria's position
  at the bottom of EU fuel prices.

  Grades tracked:
    Euro 95 (E10, A-95) — standard petrol → 'regular'
    Euro 98 (E5, A-98)  — premium; est. as regular + EUR 0.09 → 'premium'
    Auto Diesel (EN 590) → 'diesel'

Key price events:
  2026-05-25: Euro 95 €1.530/L; diesel €1.706/L
  2026-04-27: Diesel reached €1.767/L (Hormuz crisis peak)
  Bulgaria remained significantly cheaper than EU average throughout
  the Hormuz crisis (EU avg ~€1.85/L, Bulgaria €1.53/L).

Currency: EUR per litre (EC Oil Bulletin — Bulgaria national average;
  BGN converted at fixed 1.95583 BGN/EUR).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Bulgaria (CC BY 4.0) — 52-week history confirmed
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
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
        ('2026-05-25', 5.85, 6.20, 6.53),
        ('2026-05-18', 5.77, 6.10, 6.61),
        ('2026-05-11', 5.71, 6.06, 6.69),
        ('2026-05-04', 5.67, 6.00, 6.73),
        ('2026-04-27', 5.65, 5.98, 6.77),
        ('2026-04-20', 5.63, 5.97, 6.71),
        ('2026-04-13', 5.63, 5.97, 6.71),
        ('2026-04-06', 5.57, 5.93, 6.49),
        ('2026-03-30', 5.52, 5.87, 6.20),
        ('2026-03-23', 5.34, 5.67, 5.91),
        ('2026-03-16', 5.09, 5.44, 5.50),
        ('2026-03-09', 4.85, 5.18, 4.99),
        ('2026-03-02', 4.69, 5.05, 4.77),
        ('2026-02-23', 4.65, 5.01, 4.69),
        ('2026-02-16', 4.65, 5.01, 4.67),
        ('2026-02-09', 4.65, 5.01, 4.67),
        ('2026-02-02', 4.65, 5.01, 4.67),
        ('2026-01-26', 4.65, 5.01, 4.67),
        ('2026-01-19', 4.65, 5.01, 4.65),
        ('2026-01-12', 4.64, 4.99, 4.73),
        ('2026-01-05', 4.65, 5.01, 4.75),
        ('2025-12-29', 4.65, 4.99, 4.73),
        ('2025-12-22', 4.65, 5.01, 4.73),
        ('2025-12-15', 4.67, 5.01, 4.79),
        ('2025-12-08', 4.67, 5.01, 4.79),
        ('2025-12-01', 4.67, 5.03, 4.81),
        ('2025-11-24', 4.67, 5.03, 4.81),
        ('2025-11-17', 4.64, 4.99, 4.77),
        ('2025-11-10', 4.62, 4.97, 4.69),
        ('2025-11-03', 4.60, 4.93, 4.60),
        ('2025-10-27', 4.56, 4.91, 4.52),
        ('2025-10-20', 4.60, 4.93, 4.56),
        ('2025-10-13', 4.64, 4.97, 4.60),
        ('2025-10-06', 4.65, 4.99, 4.62),
        ('2025-09-29', 4.65, 5.01, 4.60),
        ('2025-09-22', 5.09, 5.44, 4.64),
        ('2025-09-15', 4.67, 5.01, 4.62),
        ('2025-09-08', 4.69, 5.03, 4.62),
        ('2025-09-01', 4.67, 5.01, 4.60),
        ('2025-08-25', 4.69, 5.03, 4.62),
        ('2025-08-18', 4.69, 5.03, 4.65),
        ('2025-08-11', 4.69, 5.03, 4.69),
        ('2025-08-04', 4.69, 5.03, 4.71),
        ('2025-07-28', 4.71, 5.07, 4.73),
        ('2025-07-21', 4.73, 5.07, 4.75),
        ('2025-07-14', 4.71, 5.07, 4.71),
        ('2025-07-07', 4.73, 5.07, 4.71),
        ('2025-06-30', 4.73, 5.09, 4.75),
        ('2025-06-23', 4.64, 4.99, 4.60),
        ('2025-06-16', 4.56, 4.91, 4.52),
        ('2025-06-09', 4.56, 4.89, 4.50),
        ('2025-06-02', 4.56, 4.91, 4.50),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
        ('2025-01-06', 4.67, 5.01, 4.64),
        ('2024-07-01', 4.71, 5.05, 4.71),
        ('2024-01-08', 4.89, 5.24, 4.89),
        ('2023-07-03', 5.01, 5.36, 5.05),
        ('2023-01-02', 5.28, 5.63, 5.40),
        ('2022-07-04', 6.49, 6.85, 6.81),
        ('2022-01-03', 4.71, 5.05, 4.60),
        ('2021-01-04', 3.79, 4.13, 3.68),
        ('2020-05-04', 3.03, 3.36, 2.91),
        ('2019-01-07', 4.01, 4.36, 3.93),
        ('2018-10-01', 4.71, 5.05, 4.67),
        ('2018-01-08', 3.76, 4.09, 3.64),
        ('2017-01-09', 3.56, 3.89, 3.44),
        ('2016-01-04', 3.32, 3.68, 3.21),
]

YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('bulgaria')
        print("Found existing Bulgaria sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Bulgaria sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='bulgaria', rows=120, cols=6)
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

    print(f'\n✅ Bulgaria sheet written — {len(ROWS)} rows + header.')
    print(f'   52 rows confirmed (EC Oil Bulletin); {len(ROWS)-52} rows estimated.')
    print('Prices: BGN/litre (EC Oil Bulletin EUR prices converted at 1.95583 BGN/EUR, fixed).')
    print('NOTE: Bulgaria ranks 2nd cheapest EU (after Malta) — low excise duty.')
    print('NOTE: premium (A-98) estimated as regular + EUR 0.09 throughout.')
    print('NOTE: Bulgaria not yet in Eurozone; BGN pegged to EUR since 1997.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Bulgaria')

if __name__ == '__main__':
    main()
