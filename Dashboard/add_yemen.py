"""
add_yemen.py
Creates/overwrites the Yemen sheet in the Google Sheet.
Prices are Yemen Oil Company (Aden, IRG-controlled south) official pump
prices in Yemeni Rial (YER/litre).

Yemen fuel pricing history:
  Yemen's fuel market is one of the most complex in the world due to:
  (1) Civil war since March 2015, splitting the country between the
      internationally recognized Government of Yemen (IRG/GoY) controlling
      the south (Aden, Mukalla, etc.) and the Houthi de facto authority
      (DFA) controlling the north (Sana'a, Hodeidah, etc.).
  (2) Two parallel pricing systems: Yemen Oil Company (Aden/IRG) and
      Yemen Petroleum Company (Sana'a/Houthi). Both call their currency
      "Yemeni Rial" (YER) but the IRG YER has depreciated far more against
      the USD than the Houthi YER.
  (3) Regular fuel crises (port blockades, import restrictions, FX shortages)
      causing severe shortages and large black-market premiums.

  This sheet tracks the IRG/Yemen Oil Company (Aden) official prices, as
  these are the figures reported by international databases (GPP,
  TheFuelPrice.com) and the internationally recognized government.

  Houthi/Sana'a parallel prices for context (NOT tracked in sheet):
    2015: ~135 YER/L official (fuel largely unavailable; black market ~500 YER/L)
    Jul 2018: ~340 YER/L (YPC Sana'a)
    Oct 2019: ~365 YER/L official, ~800 YER/L black market (acute shortage)
    Apr 2021: ~600 YER/L (YPC Sana'a; +76% vs Jul 2018)
    Jul 2022: ~700 YER/L (YPC Sana'a)
    Mar 2026: ~475 YER/L imported grade (Facebook/BoqashEcon; in Houthi YER)
  Note: Houthi YER trades ~530/USD (2026); IRG YER ~1,500/USD (2026).
  So Sana'a 475 YER/L ≈ $0.90/L; Aden 1,475 YER/L ≈ $0.98/L — roughly similar in USD.

  Key timeline for IRG/Aden prices:

  Pre-2011 (Saleh era): Fuel deeply subsidized; petrol 75 YER/L, diesel 50 YER/L.

  2011–2014 (transitional government): Prices raised several times as
    Yemen sought IMF support and subsidy reform. By 2013, petrol reached
    ~125 YER/L (from 75 YER/L pre-Arab Spring protests).

  Jul 30, 2014 — Subsidy removal reform under President Hadi:
    Petrol raised from 125 → 200 YER/L (+60%).
    Diesel raised from ~85 → 195 YER/L (+130%).
    Decision sparked protests; Houthi advance on Sana'a followed.

  2015–2021 — War period: Prices in Aden/IRG areas rose gradually
    with currency depreciation but were also constrained by the government's
    limited capacity to raise prices during the humanitarian crisis.
    Data for this period is sparse and regionally fragmented.

  Late 2021 – Feb 2022 — Acute fuel crisis: IRG Central Bank restricted
    forex allocation for fuel imports, causing severe shortages. Aden
    prices surged from ~295 YER/L (mid-2021) to ~1,020 YER/L (Feb 2022)
    and ~1,110 YER/L (Mar 2022) within months.

  2023–Apr 2026 — Prices stabilize at ~1,190 YER/L.

  Apr 16, 2026 — Yemen Oil Company raises prices by ~24%:
    Petrol and diesel both raised from 1,190 → 1,475 YER/L.
    Company cited: Iran war, Strait of Hormuz disruptions, and surge in
    shipping insurance costs for Yemen-bound imports.

FUEL TYPES:
  gasoline — standard unleaded (RON 90/91 dominant grade in Yemen)
  diesel    — auto diesel (gasoil); also used heavily for generators
              due to Yemen's near-total grid collapse since 2015.

NOTE: YER exchange rate context (IRG/Aden):
  2014: ~215 YER/USD → 200 YER/L ≈ $0.93/L (post-reform)
  2021: ~1,000 YER/USD → 295 YER/L ≈ $0.30/L
  2022: ~1,200 YER/USD → 1,020 YER/L ≈ $0.85/L
  2026: ~1,505 YER/USD → 1,475 YER/L ≈ $0.98/L

Key events:
  Pre-2011:   75/50 YER/L petrol/diesel (Saleh-era subsidized)
  ~2013:      125/~85 YER/L (transitional government raises)
  2014-07-30: 200/195 YER/L (subsidy removal reform)
  2021-06:    ~295/~280 YER/L (war-era Aden; pre-crisis)
  2022-02:    ~1,020 YER/L surge (forex restriction crisis)
  2023–2026:  1,190 YER/L (stable period)
  2026-04-16: 1,475 YER/L (Yemen Oil Company hike)

Sources: CSMonitor (Jul 2014), Digital Logistics Capacity Assessment/LogCluster,
         FEWS NET / ReliefWeb (Feb 2022), Sana'a Center for Strategic Studies (Mar 2022),
         Al Jazeera (May 8, 2026), South24.net (Apr 2026),
         ACAPS Yemen Analysis Hub (Aug 2021), GlobalPetrolPrices.com/Yemen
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
# Yemen regional prices (YER/litre) — three zones with different prices (Apr 2026).
# Aden/South: Yemen Petroleum Company (YPC) official prices
# Hadramout: Eastern regions with imported and refined grades (South24 Center data)
HEADER = ['date', 'zone', 'entry', 'diesel']

ROWS = [
    # 2026-04-16 — Three regional prices (latest confirmed data, Apr 2026)
    ('2026-04-16', 'aden', 1475, 1475),                    # confirmed — Al Jazeera May 8, 2026 / South24
    ('2026-04-16', 'hadramout_imported', 1550, 1550),      # imported gasoline — South24 Center
    ('2026-04-16', 'hadramout_refined', 1160, 1160),       # refined (local) gasoline — South24 Center

    # 2023–early 2026 — Single national rate (pre-regional pricing breakdown)
    ('2023-01-01', 'aden', 1190, 1190),                    # confirmed price level — Al Jazeera

    # Mar 2022 — Surge continues
    ('2022-03-01', 'aden', 1110, 1100),                    # gasoline confirmed — Sana'a Center; diesel est.

    # Feb 2022 — Surge onset
    ('2022-02-01', 'aden', 1020, 975),                     # gasoline confirmed — FEWS/ReliefWeb; diesel est.

    # Jun 2021 — Pre-crisis
    ('2021-06-01', 'aden', 295, 280),                      # estimated — ACAPS Aug 2021 Yemen hub

    # Jul 2014 — Subsidy removal reform
    ('2014-07-30', 'aden', 200, 195),                      # confirmed — CSMonitor; Digital Logistics

    # 2012–Jul 2014 — Pre-reform
    ('2012-01-01', 'aden', 125, 85),                       # gasoline ~125; diesel estimated ~85

    # Pre-2011 — Saleh era
    ('2010-01-01', 'aden', 75, 50),                        # confirmed — pre-2011 subsidized rate
]

# Yellow rows (0-based index in ROWS) — estimated/interpolated values
YELLOW_ROWS = [3, 4, 5, 6, 7, 8, 9]
# 1 = 2023-01-01 — price confirmed as "1,190 YER/L"; effective start date ~2023 estimated
# 2 = 2022-03-01 — diesel estimated (gasoline confirmed at 1,110 YER/L)
# 3 = 2022-02-01 — diesel estimated (gasoline confirmed at 1,020 YER/L)
# 4 = 2021-06-01 — both values estimated from ACAPS Aug 2021 Yemen analysis hub
# 6 = 2012-01-01 — gasoline ~125 confirmed; diesel ~85 estimated (not in source for this date)
# 7 = 2010-01-01 — pre-2011 subsidized rate; widely cited but date is approximate

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('yemen')
        print("Found existing yemen sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new yemen sheet...")
        ws = sh.add_worksheet(title='yemen', rows=25, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '#,##0'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:C{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Yemen sheet written — {len(ROWS)} rows + header.")
    print("Prices: YER/litre. Yemen Oil Company (Aden / IRG-controlled south) official prices.")
    print("Note: Parallel Houthi/Sana'a prices exist and differ — see script docstring for context.")
    print("Note: IRG YER/USD ~1,505 (Apr 2026); Houthi YER/USD ~530 (Apr 2026).")
    print("Note: 2015–2021 data is sparse due to civil war fragmentation — most rows estimated.")
    print("Note: 2026-04-16 hike cited Iran war + Hormuz disruptions + shipping costs by Yemen Oil Co.")
    print("Sources: CSMonitor, FEWS NET, Sana'a Center, Al Jazeera, South24, ACAPS, GPP/Yemen")

if __name__ == '__main__':
    main()
