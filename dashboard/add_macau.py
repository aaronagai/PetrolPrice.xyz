"""
add_macau.py
Creates/overwrites the Macau sheet in the Google Sheet.
Prices are retail pump prices in MOP (Macanese Pataca) per litre.

Macau fuel pricing structure:
  Retail fuel prices in Macau are not freely market-priced. The Economic
  and Technological Development Bureau (DSEDT/EPPE) sets maximum pump
  prices and announces adjustments. Prices change infrequently — sometimes
  remaining flat for weeks or months — rather than updating weekly like
  EC Oil Bulletin countries. Prices typically move in MOP 0.50–1.00
  increments.

  Grades tracked:
    98 Unleaded (ULG 98, RON 98) — the ONLY petrol grade sold in Macau
      as of 2024. Labelled 'regular' for schema compatibility. Macau does
      not sell 95 unleaded; the government announced in early 2024 it was
      working towards introducing 95-RON as a cheaper alternative.
    Diesel (Diesel Automotivo) — automotive diesel → 'diesel'

  NOTE: 'premium' column is set equal to 'regular' (98 unleaded only —
  no separate premium grade exists in Macau). Treat premium as N/A.

  NOTE: All rows are estimated. Official price change announcements are
  not available in a consolidated weekly historical series. Prices are
  reconstructed from CEIC Data monthly series (data from 1994), Consumer
  Council reports, and Numbeo user contributions.

  Confirmed reference anchors:
    CEIC: MOP 5.00/L (Mar 1994 — record low)
    CEIC: MOP 12.81/L (Jun 2008 — pre-2022 record high)
    CEIC: MOP 11.07/L (Jun 2018)
    Consumer Council: +MOP 1.66/L net change from Jan 2020 to Dec 2023
    Consumer Council: +20.8% annual increase in 2022
    Numbeo: MOP 14.65/L (current, range 14.00–15.45, as of 2025/2026)

  Currency: MOP is pegged to HKD at 1.03 MOP/HKD, and HKD is pegged
  to USD at ~7.80 HKD/USD, giving a stable MOP/USD rate of ~8.03–8.07.
  MOP prices are therefore closely linked to global USD-denominated
  oil prices rather than any currency exchange rate movements.

Key price events:
  1994: Record low MOP 5.00/L (CEIC)
  2008: Pre-2022 record high MOP 12.81/L (Jun 2008 oil spike)
  2009: Sharp fall post-2008; prices dropped ~30%
  2016: Low oil era — est. MOP 9.00/L
  2018: MOP 11.07/L (CEIC confirmed)
  2020: COVID dip — prices fell ~MOP 1.00 from Jan; partial recovery by year end
  2022: +20.8% annual increase (Ukraine war / supply shock)
  2022 peak: est. MOP 15.50–16.00/L (new all-time high)
  2023: Prices retreated; Dec 2023 ≈ Jan 2020 + MOP 1.66
  2025: Stable ~MOP 14.50–14.65/L
  2026: Hormuz crisis (from Feb 28) drove spike; est. peak MOP 17.00–17.50/L

Currency: MOP (Macanese Pataca) per litre.

Sources:
  CEIC Data — Macau List Price: Unleaded Gasoline (1994–2018)
  Macau Consumer Council / DSEDT — price adjustment announcements
  Numbeo — crowdsourced current price data (consumer.gov.mo, 2025/2026)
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
# Macau retail pump prices (MOP per litre).
# date = approximate effective date of price (prices change infrequently).
# regular = 98 Unleaded (only petrol grade; 'premium' column = same value).
# diesel = automotive diesel.
# ALL ROWS ESTIMATED — prices reconstructed from confirmed anchors (see docstring).
# Prices formatted to 2 decimal places (MOP values are whole or half-MOP).
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── 2026 — Hormuz crisis spike (Feb 28 onwards) + estimates ─────────────
    ('2026-05-19', 16.00, 16.00, 14.50),  # est — post-Hormuz partial easing
    ('2026-05-05', 16.50, 16.50, 14.80),  # est
    ('2026-04-21', 17.00, 17.00, 15.50),  # est — Hormuz peak region
    ('2026-04-07', 17.50, 17.50, 15.80),  # est — near Hormuz peak
    ('2026-03-24', 17.00, 17.00, 15.50),  # est — Hormuz spike building
    ('2026-03-10', 15.50, 15.50, 14.00),  # est — early Hormuz impact
    ('2026-02-24', 14.70, 14.70, 13.30),  # est — pre-Hormuz
    ('2026-02-10', 14.65, 14.65, 13.20),  # est — aligned with Numbeo anchor
    ('2026-01-13', 14.50, 14.50, 13.10),  # est
    # ── 2025 ─────────────────────────────────────────────────────────────────
    ('2025-11-03', 14.50, 14.50, 13.00),  # est
    ('2025-08-04', 14.50, 14.50, 13.00),  # est
    ('2025-05-05', 14.50, 14.50, 13.10),  # est
    ('2025-02-03', 14.50, 14.50, 13.00),  # est
    # ── 2024 ─────────────────────────────────────────────────────────────────
    ('2024-10-07', 14.50, 14.50, 13.00),  # est
    ('2024-07-01', 14.50, 14.50, 13.00),  # est
    ('2024-04-01', 14.00, 14.00, 12.80),  # est
    ('2024-01-08', 14.00, 14.00, 12.80),  # est
    # ── 2023 ─────────────────────────────────────────────────────────────────
    ('2023-10-02', 14.00, 14.00, 12.80),  # est — prices retreated from 2022 peak
    ('2023-07-03', 14.00, 14.00, 12.50),  # est
    ('2023-04-03', 14.50, 14.50, 13.00),  # est
    ('2023-01-02', 14.50, 14.50, 13.00),  # est — Dec 2023 ≈ Jan 2020 + 1.66 MOP
    # ── 2022 — Ukraine war price shock (+20.8% annual avg) ───────────────────
    ('2022-10-03', 15.50, 15.50, 14.00),  # est — near 2022 peak
    ('2022-07-04', 16.00, 16.00, 14.50),  # est — 2022 all-time high region
    ('2022-04-04', 15.00, 15.00, 13.50),  # est — rising fast post-Ukraine invasion
    ('2022-01-03', 12.50, 12.50, 11.20),  # est — pre-Ukraine Jan 2022
    # ── 2021 ─────────────────────────────────────────────────────────────────
    ('2021-10-04', 12.50, 12.50, 11.20),  # est — recovering with oil prices
    ('2021-04-05', 12.00, 12.00, 10.80),  # est
    ('2021-01-04', 11.50, 11.50, 10.50),  # est — COVID recovery; low oil
    # ── 2020 — COVID price dip ────────────────────────────────────────────────
    ('2020-05-04', 11.00, 11.00, 10.00),  # est — COVID low; oil price collapse
    ('2020-01-06', 12.00, 12.00, 10.80),  # est — Jan 2020 (anchor: +1.66 from here)
    # ── 2019 ─────────────────────────────────────────────────────────────────
    ('2019-07-01', 12.00, 12.00, 10.80),  # est
    ('2019-01-07', 11.50, 11.50, 10.30),  # est
    # ── 2018 ─────────────────────────────────────────────────────────────────
    ('2018-06-04', 11.07, 11.07, 9.90),   # ANCHOR — CEIC confirmed (Jun 2018)
    ('2018-01-08', 10.50, 10.50, 9.40),   # est
    # ── 2017 ─────────────────────────────────────────────────────────────────
    ('2017-07-03', 10.00, 10.00, 9.00),   # est
    ('2017-01-02', 9.50, 9.50, 8.60),     # est
    # ── 2016 — low oil era ───────────────────────────────────────────────────
    ('2016-07-04', 9.00, 9.00, 8.20),     # est — global oil price trough
    ('2016-01-04', 9.00, 9.00, 8.20),     # est
    # ── 2015 ─────────────────────────────────────────────────────────────────
    ('2015-01-05', 10.50, 10.50, 9.40),   # est — falling oil from 2014 peak
    # ── 2014 ─────────────────────────────────────────────────────────────────
    ('2014-07-07', 12.50, 12.50, 11.20),  # est — near 2014 pre-drop peak
    ('2014-01-06', 12.50, 12.50, 11.20),  # est
    # ── 2013 ─────────────────────────────────────────────────────────────────
    ('2013-01-07', 12.50, 12.50, 11.00),  # est
    # ── 2012 ─────────────────────────────────────────────────────────────────
    ('2012-07-02', 13.00, 13.00, 11.50),  # est — elevated post-2011
    ('2012-01-02', 12.50, 12.50, 11.00),  # est
    # ── 2011 ─────────────────────────────────────────────────────────────────
    ('2011-07-04', 13.00, 13.00, 11.50),  # est
    ('2011-01-03', 11.00, 11.00, 9.80),   # est
    # ── 2010 ─────────────────────────────────────────────────────────────────
    ('2010-07-05', 10.00, 10.00, 8.90),   # est
    ('2010-01-04', 9.50, 9.50, 8.50),     # est
    # ── 2009 — post-2008 crash ───────────────────────────────────────────────
    ('2009-07-06', 9.00, 9.00, 8.20),     # est — partial recovery
    ('2009-01-05', 8.00, 8.00, 7.30),     # est — post-crash low
    # ── 2008 — oil price spike ───────────────────────────────────────────────
    ('2008-06-02', 12.81, 12.81, 11.30),  # ANCHOR — CEIC pre-2022 record high
    ('2008-01-07', 10.00, 10.00, 9.00),   # est
    # ── 2007 ─────────────────────────────────────────────────────────────────
    ('2007-01-08', 8.50, 8.50, 7.80),     # est
    # ── 2006 ─────────────────────────────────────────────────────────────────
    ('2006-01-02', 7.50, 7.50, 7.00),     # est
    # ── 2005 ─────────────────────────────────────────────────────────────────
    ('2005-01-03', 7.00, 7.00, 6.50),     # est
    # ── 2000 ─────────────────────────────────────────────────────────────────
    ('2000-01-03', 5.80, 5.80, 5.30),     # est — pre-2000s level
    # ── 1994 — CEIC data start ───────────────────────────────────────────────
    ('1994-03-07', 5.00, 5.00, 4.60),     # ANCHOR — CEIC record low (Mar 1994)
]

# ALL rows treated as estimated (yellow)
YELLOW_ROWS = list(range(0, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('macau')
        print("Found existing Macau sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Macau sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='macau', rows=100, cols=6)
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

    print(f'\n✅ Macau sheet written — {len(ROWS)} rows + header.')
    print(f'   0 rows confirmed; {len(ROWS)} rows estimated (all yellow).')
    print('Prices: MOP/litre. MOP is pegged to USD (~8.07 MOP/USD).')
    print('NOTE: Macau sells only 98 Unleaded. premium column = regular (no separate grade).')
    print('NOTE: Prices set by DSEDT/EPPE — change infrequently, not weekly.')
    print('NOTE: 95 Unleaded introduction announced Jan 2024 but not yet available.')
    print('NOTE: 2026 Hormuz crisis drove est. all-time high ~MOP 17.50/L (Apr 2026).')
    print('Sources: CEIC Data | Macau Consumer Council | Numbeo')

if __name__ == '__main__':
    main()
