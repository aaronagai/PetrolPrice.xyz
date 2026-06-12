"""
add_ireland.py
Creates/overwrites the Ireland sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Ireland, in EUR per litre.

Ireland fuel pricing structure:
  There is no government-set maximum pump price in Ireland. Prices are
  fully market-driven. The European Commission surveys prices weekly
  (Monday) across all EU member states; Ireland reports Euro 95 (E10)
  petrol and diesel as national averages.

  Grades tracked:
    Euro 95 (E10) — standard petrol (RON 95); the dominant grade → 'regular'
    Diesel        — standard auto diesel → 'diesel'

  No premium/super grade is tracked in the EC Oil Bulletin.

  Taxes included: VAT 23% + excise duty on petrol (€0.5984/L) and diesel
  (€0.5356/L). Ireland's excise duty was temporarily cut from March 2022
  and fully restored to pre-cut levels by August 1, 2024.

  Ireland consistently ranks among the highest-priced EU nations for fuel,
  typically #20–24 of 27 countries.

Key price events:
  2020-04: COVID collapse — Euro 95 fell to ~€0.94/L (all-time low)
  2022-03-10: Government excise cut introduced (~16c/L on petrol, ~8c/L diesel)
  2022-06/07: Russia-Ukraine war peak — Euro 95 ~€2.04/L; diesel ~€2.07/L
  2024-08-01: Excise duty fully restored to pre-cut levels
  2026-04-06: All-time highs — Euro 95 €2.169/L; diesel €2.180/L (Hormuz crisis)
  2026-05-25: Prices easing — Euro 95 €1.827/L; diesel €1.933/L

Currency: Euro (EUR, €).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Ireland (CC BY 4.0)
  AA Ireland (theaa.ie)
  RTÉ News / Irish Times fuel price reporting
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
# European Commission Weekly Oil Bulletin — Ireland national average.
# Date = Monday of the survey week.
# regular = Euro 95 E10; diesel = ULSD.
# Yellow rows = estimated (weekly data not available from EC bulletin for those dates).
HEADER = ['date', 'regular', 'diesel']

ROWS = [
    # 2026 — Hormuz crisis spike (Apr 6 all-time highs) then partial easing
    ('2026-05-25', 1.827, 1.933),  # confirmed — EC Oil Bulletin / fuel-prices.eu May 25
    ('2026-05-18', 1.826, 1.950),  # confirmed — EC Oil Bulletin / fuel-prices.eu May 18
    ('2026-05-11', 1.870, 1.990),  # estimated — interpolated from May 4 and May 18
    ('2026-05-04', 1.910, 2.020),  # estimated — AA Ireland Apr avg ~€1.91; diesel ~€2.14
    ('2026-04-27', 1.960, 2.060),  # estimated — declining from Apr 6 peak
    ('2026-04-20', 2.020, 2.100),  # estimated — AA Ireland: prices stayed high post-Apr 13
    ('2026-04-13', 2.100, 2.160),  # estimated — AA Ireland: high despite slight pullback
    ('2026-04-06', 2.169, 2.180),  # confirmed — all-time highs; EC Oil Bulletin Apr 6
    ('2026-03-30', 1.940, 2.040),  # estimated — rapid rise toward Apr 6 peak
    ('2026-03-23', 1.870, 1.960),  # estimated — interpolated
    ('2026-03-16', 1.800, 1.850),  # estimated — interpolated
    ('2026-03-09', 1.747, 1.755),  # E95 confirmed (+0.4% from Mar 2); diesel estimated
    ('2026-03-02', 1.740, 1.738),  # confirmed — EC Oil Bulletin Mar 2
    # 2026 Jan–Feb — gradual decline from late 2025
    ('2026-02-23', 1.739, 1.737),  # confirmed — EC Oil Bulletin
    ('2026-02-16', 1.738, 1.735),  # confirmed
    ('2026-02-09', 1.738, 1.734),  # confirmed
    ('2026-02-02', 1.736, 1.727),  # confirmed
    ('2026-01-26', 1.729, 1.719),  # confirmed
    ('2026-01-19', 1.722, 1.715),  # confirmed
    ('2026-01-12', 1.719, 1.713),  # confirmed
    ('2026-01-05', 1.723, 1.718),  # confirmed
    # 2025 Q4 — mild uptick Nov–Dec
    ('2025-12-29', 1.735, 1.733),  # confirmed
    ('2025-12-22', 1.743, 1.743),  # confirmed
    ('2025-12-15', 1.753, 1.753),  # confirmed
    ('2025-12-08', 1.755, 1.755),  # confirmed
    ('2025-12-01', 1.754, 1.751),  # confirmed
    ('2025-11-24', 1.748, 1.704),  # confirmed
    ('2025-11-17', 1.745, 1.695),  # confirmed
    ('2025-11-10', 1.742, 1.683),  # confirmed
    ('2025-11-03', 1.736, 1.678),  # confirmed
    ('2025-10-27', 1.728, 1.670),  # confirmed
    ('2025-10-20', 1.726, 1.671),  # confirmed
    ('2025-10-13', 1.719, 1.666),  # confirmed
    ('2025-10-06', 1.717, 1.664),  # confirmed
    # 2025 Q3 — summer stable period
    ('2025-09-29', 1.713, 1.661),  # confirmed
    ('2025-09-22', 1.708, 1.658),  # confirmed
    ('2025-09-15', 1.706, 1.657),  # confirmed
    ('2025-09-08', 1.702, 1.653),  # confirmed
    ('2025-09-01', 1.706, 1.658),  # confirmed
    ('2025-08-25', 1.710, 1.694),  # confirmed
    ('2025-08-18', 1.713, 1.702),  # confirmed
    ('2025-08-11', 1.717, 1.706),  # confirmed
    ('2025-08-04', 1.718, 1.707),  # confirmed
    ('2025-07-28', 1.719, 1.706),  # confirmed
    ('2025-07-21', 1.720, 1.701),  # confirmed
    ('2025-07-14', 1.723, 1.700),  # confirmed
    ('2025-07-07', 1.725, 1.700),  # confirmed
    # 2025 Q2 — gradual decline from Mar peak
    ('2025-06-30', 1.712, 1.680),  # confirmed
    ('2025-06-23', 1.691, 1.649),  # confirmed
    ('2025-06-16', 1.688, 1.644),  # confirmed
    ('2025-06-09', 1.688, 1.648),  # confirmed
    ('2025-06-02', 1.688, 1.648),  # confirmed
    ('2025-05-26', 1.692, 1.653),  # confirmed
    ('2025-05-19', 1.689, 1.653),  # confirmed
    ('2025-05-12', 1.695, 1.661),  # confirmed
    ('2025-05-05', 1.709, 1.678),  # confirmed
    ('2025-04-28', 1.721, 1.694),  # confirmed
    ('2025-04-21', 1.732, 1.708),  # confirmed
    ('2025-04-14', 1.743, 1.722),  # confirmed
    ('2025-04-07', 1.750, 1.730),  # confirmed
    ('2025-03-31', 1.751, 1.734),  # confirmed
    ('2025-03-24', 1.762, 1.749),  # confirmed
    ('2025-03-17', 1.781, 1.765),  # confirmed
    ('2025-03-10', 1.791, 1.774),  # confirmed
    ('2025-03-03', 1.802, 1.782),  # confirmed — EC Oil Bulletin Mar 3 (1Y prior to Mar 2026)
    # 2025 Jan–Feb — estimated (above 52-week history window)
    ('2025-02-24', 1.795, 1.773),  # estimated — pre-Mar peak approach
    ('2025-02-17', 1.785, 1.765),  # estimated
    ('2025-02-10', 1.780, 1.760),  # estimated
    ('2025-02-03', 1.775, 1.755),  # estimated
    ('2025-01-27', 1.765, 1.745),  # estimated
    ('2025-01-20', 1.760, 1.742),  # estimated
    ('2025-01-13', 1.755, 1.738),  # estimated
    ('2025-01-06', 1.760, 1.740),  # estimated — Jan 2025 baseline (yr avg €1.737)
]

# 0-based indices within ROWS that are estimated (yellow highlighting)
YELLOW_ROWS = [2, 3, 4, 5, 6, 8, 9, 10, 11, 65, 66, 67, 68, 69, 70, 71, 72]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('ireland')
        print("Found existing Ireland sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Ireland sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='ireland', rows=200, cols=5)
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

    ws.format('A1:D500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})
    time.sleep(0.5)

    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:C{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Ireland sheet written — {len(ROWS)} rows + header.')
    print(f'   {len(YELLOW_ROWS)} rows highlighted yellow (estimated).')
    print('Prices: EUR/litre. European Commission Weekly Oil Bulletin, national average.')
    print('NOTE: No premium grade tracked — EC Oil Bulletin covers Euro 95 and diesel only.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Ireland | theaa.ie')

if __name__ == '__main__':
    main()
