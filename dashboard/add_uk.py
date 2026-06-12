"""
add_uk.py
Creates/overwrites the UK sheet in the Google Sheet.
Prices are DESNZ (Dept. for Energy Security and Net Zero) weekly national
average retail pump prices in GBP per litre.

UK fuel pricing structure:
  There is no government-regulated pump price in the UK. Prices are fully
  market-driven. DESNZ surveys six major companies (four oil companies and
  two supermarkets) every Monday, covering ~60% of total UK market volume.
  The survey produces a national weekly average published each Tuesday.

  Grades tracked:
    E10 (ULSP/RON95) — standard unleaded; majority of UK petrol sales → 'regular'
    Super Unleaded    — RON 97-98 (E5); premium grade, ~15% market share → 'premium'
    Diesel (ULSD)     — standard auto diesel → 'diesel'

  NOTE: Super Unleaded is NOT included in the official DESNZ survey —
  only E10 and diesel are officially published. The 'premium' column uses
  an estimated spread of +£0.16/L above E10, consistent with the long-run
  average Super Unleaded premium. All premium values should be treated as
  approximate; there is no official weekly Super Unleaded series.

  Fuel duty: 52.95p/L (reduced from 57.95p/L by a temporary 5p cut in
  March 2022, extended repeatedly and still in effect as of May 2026).
  VAT: 20% on pump price.

  Regional variation exists (~5–8p/L between cheapest London/SE and most
  expensive rural Scotland/NI) but no regional breakdown is included here.
  All prices are UK national averages.

Key price events:
  2020-04/05: COVID demand collapse — E10 fell to ~104p/L (£1.04/L)
  2022-07-04: All-time high — E10 £1.9155/L; diesel £1.9922/L
  2022-03-23: 5p fuel duty cut introduced (52.95p/L)
  2025: Prices stable ~£1.31–1.40/L for E10
  2026-03 onwards: Hormuz crisis — diesel surged to £1.92/L by Apr 13

Sources:
  DESNZ Weekly Road Fuel Prices (gov.uk/government/statistics/weekly-road-fuel-prices)
  RAC Fuel Watch (rac.co.uk)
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
# DESNZ weekly national average pump prices (GBP per litre).
# Date = week commencing (Monday).
# regular = E10 ULSP (confirmed); diesel = ULSD (confirmed).
# premium = Super Unleaded estimated as regular + £0.16 (no official series).
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026 — Hormuz crisis spike from Mar 9; partial easing from Apr 20
    ('2026-05-25', 1.5878, 1.7478, 1.8507),
    ('2026-05-18', 1.5739, 1.7339, 1.8656),
    ('2026-05-11', 1.5681, 1.7281, 1.8814),
    ('2026-05-04', 1.5682, 1.7282, 1.8879),
    ('2026-04-27', 1.5699, 1.7299, 1.8981),
    ('2026-04-20', 1.5762, 1.7362, 1.9124),
    ('2026-04-13', 1.5817, 1.7417, 1.9214),  # diesel 2026 peak: £1.9214
    ('2026-04-06', 1.5465, 1.7065, 1.8675),
    ('2026-03-30', 1.4878, 1.6478, 1.7652),
    ('2026-03-23', 1.4416, 1.6016, 1.6688),
    ('2026-03-16', 1.4028, 1.5628, 1.5878),
    ('2026-03-09', 1.3567, 1.5167, 1.4901),
    ('2026-03-02', 1.3214, 1.4814, 1.4215),
    ('2026-02-23', 1.3171, 1.4771, 1.4146),
    ('2026-02-16', 1.3160, 1.4760, 1.4146),
    ('2026-02-09', 1.3146, 1.4746, 1.4072),
    ('2026-02-02', 1.3162, 1.4762, 1.4082),
    ('2026-01-26', 1.3200, 1.4800, 1.4126),
    ('2026-01-19', 1.3264, 1.4864, 1.4182),
    ('2026-01-12', 1.3343, 1.4943, 1.4263),
    ('2026-01-05', 1.3490, 1.5090, 1.4419),
    # 2025 — stable year, gradual decline then mild uptick Q4
    ('2025-12-29', 1.3534, 1.5134, 1.4459),
    ('2025-12-22', 1.3623, 1.5223, 1.4545),
    ('2025-12-15', 1.3683, 1.5283, 1.4614),
    ('2025-12-08', 1.3668, 1.5268, 1.4623),
    ('2025-12-01', 1.3661, 1.5261, 1.4620),
    ('2025-11-24', 1.3607, 1.5207, 1.4540),
    ('2025-11-17', 1.3507, 1.5107, 1.4397),
    ('2025-11-10', 1.3465, 1.5065, 1.4331),
    ('2025-11-03', 1.3438, 1.5038, 1.4261),
    ('2025-10-27', 1.3440, 1.5040, 1.4238),
    ('2025-10-20', 1.3469, 1.5069, 1.4281),
    ('2025-10-13', 1.3481, 1.5081, 1.4299),
    ('2025-10-06', 1.3476, 1.5076, 1.4292),
    ('2025-09-29', 1.3436, 1.5036, 1.4224),
    ('2025-09-22', 1.3415, 1.5015, 1.4202),
    ('2025-09-15', 1.3381, 1.4981, 1.4169),
    ('2025-09-08', 1.3372, 1.4972, 1.4158),
    ('2025-09-01', 1.3386, 1.4986, 1.4165),
    ('2025-08-25', 1.3391, 1.4991, 1.4192),
    ('2025-08-18', 1.3430, 1.5030, 1.4217),
    ('2025-08-11', 1.3439, 1.5039, 1.4249),
    ('2025-08-04', 1.3430, 1.5030, 1.4213),
    ('2025-07-28', 1.3424, 1.5024, 1.4200),
    ('2025-07-21', 1.3409, 1.5009, 1.4185),
    ('2025-07-14', 1.3395, 1.4995, 1.4110),
    ('2025-07-07', 1.3319, 1.4919, 1.4058),
    ('2025-06-30', 1.3295, 1.4895, 1.4026),
    ('2025-06-23', 1.3233, 1.4833, 1.3903),
    ('2025-06-16', 1.3139, 1.4739, 1.3754),
    ('2025-06-09', 1.3135, 1.4735, 1.3754),
    ('2025-06-02', 1.3145, 1.4745, 1.3809),
    ('2025-05-26', 1.3199, 1.4799, 1.3837),
    ('2025-05-19', 1.3207, 1.4807, 1.3857),
    ('2025-05-12', 1.3232, 1.4832, 1.3920),
    ('2025-05-05', 1.3318, 1.4918, 1.4006),
    ('2025-04-28', 1.3384, 1.4984, 1.4081),
    ('2025-04-21', 1.3426, 1.5026, 1.4144),
    ('2025-04-14', 1.3485, 1.5085, 1.4197),
    ('2025-04-07', 1.3525, 1.5125, 1.4254),
    ('2025-03-31', 1.3491, 1.5091, 1.4226),
    ('2025-03-24', 1.3561, 1.5161, 1.4307),
    ('2025-03-17', 1.3797, 1.5397, 1.4538),
    ('2025-03-10', 1.3942, 1.5542, 1.4658),
    ('2025-03-03', 1.3961, 1.5561, 1.4688),
    ('2025-02-24', 1.3962, 1.5562, 1.4682),
    ('2025-02-17', 1.3922, 1.5522, 1.4645),
    ('2025-02-10', 1.3902, 1.5502, 1.4629),
    ('2025-02-03', 1.3874, 1.5474, 1.4613),
    ('2025-01-27', 1.3836, 1.5436, 1.4557),
    ('2025-01-20', 1.3697, 1.5297, 1.4427),
    ('2025-01-13', 1.3651, 1.5251, 1.4333),
    ('2025-01-06', 1.3660, 1.5260, 1.4330),
]

# No yellow rows — regular and diesel are 100% confirmed from DESNZ.
# Premium is estimated throughout (docstring notes this); not highlighted
# individually since the pattern is consistent and documented above.
YELLOW_ROWS = []

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('uk')
        print("Found existing UK sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new UK sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='uk', rows=200, cols=6)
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
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.0000'}})

    print(f'\n✅ UK sheet written — {len(ROWS)} rows + header.')
    print('Prices: GBP/litre. DESNZ weekly national average pump price.')
    print('NOTE: premium (Super Unleaded) estimated as regular + £0.16; no official series.')
    print('Sources: gov.uk/government/statistics/weekly-road-fuel-prices | RAC Fuel Watch')

if __name__ == '__main__':
    main()
