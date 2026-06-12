"""
add_kuwait.py
Creates/overwrites the Kuwait sheet in the Google Sheet.
Prices are Kuwait National Petroleum Company (KNPC) / Oula Fuel Company
official pump prices in Kuwaiti Dinar (KWD/litre).

Kuwait fuel pricing structure:
  Premium 91  — economy unleaded (RON 91); fixed under state subsidy framework
  Super 95    — standard unleaded (RON 95); fixed under state subsidy framework
  Ultra 98    — premium unleaded (RON 98); reviewed QUARTERLY by the Subsidies
                Evaluation Committee at the Ministry of Finance. Each quarter's
                rate is announced shortly before the 1st of that quarter.
  Diesel      — auto diesel; fixed under state subsidy framework

Premium 91, Super 95, and Diesel have remained frozen at 85, 105, and 115 fils
respectively since the September 2016 subsidy reform and have not changed since.
Only Ultra 98 moves — quarterly, in narrow bands (~5–15 fils at a time).

Date column = first day of the relevant quarter (Jan/Apr/Jul/Oct 1).
For the 2016 anchor row, the date is the reform effective date (Sep 1, 2016).

NOTE: Ultra 98 history between Q3 2021 (175 fils) and Q4 2022 (235 fils) is
incomplete — intermediate quarters are not included as source data was not
available. Yellow rows = estimated quarters where official notices were not
found.

Ultra 98 confirmed trajectory:
  Sep 2016: 165 fils (reform baseline)
  Q3 2021:  175 fils (raised from 165 — Arab Times Jul 2021)
  Q4 2022:  235 fils (confirmed — Oula/KNPC notice)
  Q1 2023:  210 fils (confirmed — Kuwait Times / Zawya Dec 2022)
  Q2 2023:  225 fils (confirmed — Arab Times Mar 2023)
  Q4 2024:  205 fils (confirmed — Arab Times Jan 2025 reference)
  Q1 2025:  200 fils (confirmed — Arab Times Jan 2025)
  Q1 2026:  200 fils (confirmed — Gulf News Dec 2025)

Sources: Arab Times Kuwait, Kuwait Times, Zawya, Gulf News,
         Kuwait National Petroleum Company (knpc.com.kw),
         Oula Fuel Company, kuwaitexpat.com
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
# KNPC / Oula official pump prices (KWD per litre)
# All prices effective from the 1st of the stated quarter.
# 91 / 95 / Diesel: frozen at 0.085 / 0.105 / 0.115 since Sep 2016.
# Ultra 98: reviewed quarterly; value in col 3.
HEADER = ['date', 'entry', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026
    ('2026-04-01', 0.085, 0.105, 0.200, 0.115),  # estimated — Q2 2026, Ultra 98 assumed unchanged; no Q2 announcement found
    ('2026-01-01', 0.085, 0.105, 0.200, 0.115),  # confirmed — Q1 2026, Ultra 98 unchanged at 200 (Gulf News Dec 2025)
    # 2025
    ('2025-10-01', 0.085, 0.105, 0.200, 0.115),  # estimated — Q4 2025, likely unchanged from Q1–Q3 2025
    ('2025-07-01', 0.085, 0.105, 0.200, 0.115),  # estimated — Q3 2025, likely unchanged
    ('2025-04-01', 0.085, 0.105, 0.200, 0.115),  # estimated — Q2 2025, likely unchanged
    ('2025-01-01', 0.085, 0.105, 0.200, 0.115),  # confirmed — Q1 2025, reduced from 205 to 200 (Arab Times Jan 2025)
    # 2024
    ('2024-10-01', 0.085, 0.105, 0.205, 0.115),  # confirmed — Q4 2024, Ultra 98 = 205 (per Jan 2025 announcement)
    ('2024-07-01', 0.085, 0.105, 0.210, 0.115),  # estimated — Q3 2024, interpolated between Q2 2023 (225) and Q4 2024 (205)
    ('2024-04-01', 0.085, 0.105, 0.210, 0.115),  # estimated — Q2 2024
    ('2024-01-01', 0.085, 0.105, 0.215, 0.115),  # estimated — Q1 2024
    # 2023
    ('2023-10-01', 0.085, 0.105, 0.220, 0.115),  # estimated — Q4 2023
    ('2023-07-01', 0.085, 0.105, 0.220, 0.115),  # estimated — Q3 2023
    ('2023-04-01', 0.085, 0.105, 0.225, 0.115),  # confirmed — Q2 2023, raised from 210 to 225 (Arab Times Mar 2023)
    ('2023-01-01', 0.085, 0.105, 0.210, 0.115),  # confirmed — Q1 2023, reduced from 235 to 210 (Kuwait Times / Zawya Dec 2022)
    # 2022 (Q4 anchor)
    ('2022-10-01', 0.085, 0.105, 0.235, 0.115),  # confirmed — Q4 2022, Ultra 98 = 235 (Zawya/Oula notice)
    # 2021 (Q3 — Ultra 98 raised from 165 to 175)
    ('2021-07-01', 0.085, 0.105, 0.175, 0.115),  # confirmed — Q3 2021, Ultra 98 raised (Arab Times Jul 2021)
    # 2016 anchor — Sep 2016 subsidy reform set all current stable grade prices
    ('2016-09-01', 0.085, 0.105, 0.165, 0.115),  # confirmed — Sep 2016 reform baseline
]

# Yellow rows (0-based index in ROWS) — estimated Ultra 98 values
YELLOW_ROWS = [0, 2, 3, 4, 7, 8, 9, 10, 11]
# 0 = Q2 2026, 2 = Q4 2025, 3 = Q3 2025, 4 = Q2 2025
# 6 = Q3 2024, 7 = Q2 2024, 8 = Q1 2024
# 9 = Q4 2023, 10 = Q3 2023

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('kuwait')
        print("Found existing Kuwait sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Kuwait sheet...")
        ws = sh.add_worksheet(title='kuwait', rows=60, cols=7)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:F500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.000'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:E{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Kuwait sheet written — {len(ROWS)} rows + header.")
    print("Prices: KWD/litre. KNPC/Oula official pump prices.")
    print("Note: Premium 91, Super 95, and Diesel frozen since Sep 2016 subsidy reform.")
    print("      Ultra 98 reviewed quarterly by the Subsidies Evaluation Committee.")
    print("Sources: Arab Times Kuwait, Kuwait Times, Zawya, Gulf News, knpc.com.kw")

if __name__ == '__main__':
    main()
