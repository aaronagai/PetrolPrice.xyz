"""
add_lebanon.py
Creates/overwrites the Lebanon sheet in the Google Sheet.
Prices are Ministry of Energy and Water / Directorate General of Oil (DGO)
official weekly pump prices in Lebanese Pound (LBP/litre).

Lebanon fuel pricing history:
  Pre-2019: Fixed official exchange rate of 1,507.5 LBP/USD.
    Fuel prices were heavily subsidised by the Central Bank (BDL).
    Gasoline was set weekly based on international prices at the official
    rate. Diesel (Gasoil) was subsidised at a much lower rate than gasoline
    (used for generators, widely relied on due to electricity outages).
  2019–2021: Lebanon economic crisis. LBP began collapsing vs USD.
    BDL continued subsidising fuel imports using dwindling FX reserves.
    Nominal LBP prices remained low despite the parallel-market collapse.
  Aug 2021: BDL officially reduced fuel subsidy following IMF pressure
    and near-depletion of FX reserves. G95 jumped from ~1,300 LBP/L
    (subsidised, Jan 2021) to ~6,450 LBP/L (Aug 22, 2021).
  Oct 2021: Full subsidy removal. G95 reached ~14,810 LBP/L
    (Oct 27, 2021). Prices now linked to international market and the
    Sayrafa/parallel exchange rate (not the old official 1,507.5 rate).
  2022–2026: Prices set weekly by Ministry of Energy. LBP continues to
    depreciate, driving nominal LBP prices sharply higher each year.
    By April 2026, G95 reached ~119,550 LBP/L (vs ~1,020 LBP/L in 2016).

FUEL TYPES:
  Gasoline 95 (gasoline_95) — standard unleaded (RON 95)
  Gasoline 98 (gasoline_98) — premium unleaded (RON 98)
  Diesel      (diesel)      — auto diesel (Gasoil); heavily subsidised
                              pre-2021, more expensive than gasoline
                              in some 2022–2023 weeks due to diesel
                              premium in international markets.

NOTE: LBP is a 2-decimal currency (100 piastres per pound), but
      piastres are effectively unused; all prices are whole numbers.
      Prices shown are per litre (DGO quotes per 20-litre gallon; values
      here are divided by 20).

Key events:
  2016-01-07: Oil crash era low; G95 at 1,020 LBP/L (~$0.68/L at official rate)
  2018-10-31: 2018 oil spike (Iran sanctions); G95 at 1,400 LBP/L (~$0.93/L)
  2020-04-22: COVID-era diesel low; Diesel at 500 LBP/L (~$0.33/L)
  2021-08-22: Partial subsidy removal; G95 jumps to 6,450 LBP/L
  2021-10-27: Full subsidy removal; G95 at 14,810 LBP/L
  2023-03-16: 2023 peak; G95 at 94,450 LBP/L (LBP/USD at ~90,000)
  2026-04-30: All-time high as of Apr 2026; G95 at 119,550 LBP/L

Sources: TheFuelPrice.com/Flb (Ministry of Energy and Water / DGO),
         Directorate General of Oil (en.dgo.gov.lb),
         GlobalPetrolPrices.com/Lebanon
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
# Ministry of Energy and Water / DGO official weekly pump prices (LBP/litre).
# Source prices are quoted per 20-litre gallon; all values divided by 20 here.
# Date = effective date of the DGO announcement.
# Pre-2021: prices set at official 1,507.5 LBP/USD subsidised rate.
# Post-Oct 2021: prices float against LBP/USD Sayrafa/market rate.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026 — LBP continues to depreciate; prices reaching all-time highs
    ('2026-04-30', 119550, 121600, 116500),  # confirmed — TheFuelPrice.com Apr 30, 2026
    ('2026-03-06',  95700,  97850,  82550),  # confirmed — TheFuelPrice.com Mar 6, 2026
    ('2026-01-02',  67950,  66000,  61850),  # confirmed — TheFuelPrice.com Jan 2, 2026
    # Note: Jan 2, 2026 anomaly — G98 (66,000) < G95 (67,950); confirmed as-is from source
    # 2025
    ('2025-12-30',  67150,  69100,  62550),  # confirmed — TheFuelPrice.com Dec 30, 2025
    ('2025-01-03',  70800,  72800,  66600),  # confirmed — TheFuelPrice.com Jan 3, 2025
    # 2024
    ('2024-01-01',  74450,  76450,  73750),  # confirmed — TheFuelPrice.com Jan 1, 2024
    # 2023 — diesel hit record high vs gasoline (international diesel premium)
    ('2023-03-16',  94450,  96700,  89600),  # confirmed — TheFuelPrice.com Mar 16 (2023 peak)
    ('2023-01-03',  34800,  35750,  38650),  # confirmed — TheFuelPrice.com Jan 3, 2023
    # 2022 — Ukraine war; BDL ends dollar supply for fuel imports (Sep 2022)
    ('2022-06-21',  33950,  34450,  36900),  # confirmed — TheFuelPrice.com Jun 21, 2022
    ('2022-01-04',  17570,  18170,  18020),  # confirmed — TheFuelPrice.com Jan 4, 2022
    # 2021 — subsidy removal: prices jump 10x between Jan and Oct
    ('2021-10-27',  14810,  15280,  13740),  # confirmed — full subsidy removal; TheFuelPrice.com Oct 27
    ('2021-08-22',   6450,   6660,   5075),  # confirmed — partial subsidy removal; TheFuelPrice.com Aug 22
    ('2021-01-06',   1300,   1345,    920),  # confirmed — still subsidised; TheFuelPrice.com Jan 6, 2021
    # 2020 — COVID-era; LBP/USD still at official 1,507.5; diesel collapsed to $0.33/L
    ('2020-04-22',   1175,   1200,    500),  # confirmed — COVID diesel low; TheFuelPrice.com Apr 22
    ('2020-01-02',   1230,   1260,    890),  # confirmed — TheFuelPrice.com Jan 2, 2020
    # 2019
    ('2019-01-02',   1105,   1135,    815),  # confirmed — TheFuelPrice.com Jan 2, 2019
    # 2018 — Iran sanctions spike; Oct 2018 was the annual gasoline peak
    ('2018-10-31',   1400,   1430,    950),  # gasoline confirmed; diesel estimated ~950 (not in source for this date)
    ('2018-01-03',   1255,   1285,    855),  # confirmed — TheFuelPrice.com Jan 3, 2018
    # 2017
    ('2017-01-04',   1155,   1185,    735),  # confirmed — TheFuelPrice.com Jan 4, 2017
    # 2016 — post-oil-crash low; G95 at ~$0.68/L at official 1,507.5 LBP/USD rate
    ('2016-01-07',   1020,   1050,    545),  # confirmed — TheFuelPrice.com Jan 7, 2016
]

# Yellow rows (0-based index in ROWS) — estimated/interpolated values
YELLOW_ROWS = [16]
# 16 = Oct 31, 2018 — gasoline confirmed; diesel not recorded in TheFuelPrice.com
#      for this specific date; estimated ~950 LBP/L based on Jan 2018 (855) /
#      Jan 2019 (815) context with 2018 oil price spike peak in October.

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('lebanon')
        print("Found existing Lebanon sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Lebanon sheet...")
        ws = sh.add_worksheet(title='lebanon', rows=35, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:D{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Lebanon sheet written — {len(ROWS)} rows + header.")
    print("Prices: LBP/litre. Ministry of Energy/DGO official weekly prices (per 20L ÷ 20).")
    print("Note: Pre-Oct 2021 prices were set at subsidised official 1,507.5 LBP/USD rate.")
    print("Note: Oct 2021 = full subsidy removal; prices now float against market LBP/USD rate.")
    print("Note: Oct 2018 diesel row is estimated (not in source for that date) — marked yellow.")
    print("Note: Jan 2, 2026 anomaly — G98 lower than G95 on that specific date (confirmed).")
    print("Sources: TheFuelPrice.com/Flb, DGO (en.dgo.gov.lb), GlobalPetrolPrices.com/Lebanon")

if __name__ == '__main__':
    main()
