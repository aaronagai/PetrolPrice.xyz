"""
add_israel.py
Creates/overwrites the Israel sheet in the Google Sheet.
Prices are Israeli Ministry of Energy and Infrastructure
official maximum pump prices for 95 octane gasoline at
self-service stations, in New Israeli Shekel (NIS/ILS, per litre).

Israel fuel pricing system:
  Prices are set monthly by the Ministry of Energy, effective at
  midnight before the first working day of each month.
  The price is calculated based on the weighted average of
  Mediterranean Basin gasoline prices (Cargoes C.I.F Med, Lavera/Genova)
  over the last 4-5 trading days of the prior month, multiplied by
  the USD/NIS exchange rate, plus excise tax and 17% VAT.

  ONLY 95 octane gasoline is government price-controlled at the pump.
  Diesel and 98 octane are unregulated ("unsupervised") — no
  consistent official price series exists for those grades.

Key events:
  2012-09: All-time record high — NIS 8.25/L (since surpassed in 2026)
  2015-2016: Oil price crash; Israeli prices fell to multi-year lows
  2020-04/05: COVID-19 collapse. Apr 2020: NIS 4.89; May 2020: NIS 4.79
              (absolute low since deregulation era)
  2022-03: Russia-Ukraine shock drives price to NIS 7.05 — highest since 2014
  2022-07: Price reaches NIS 8.08 — highest since 2012
  2022-08: Finance Minister Lieberman temporarily cut excise tax after prices
           exceeded NIS 8/L, reducing consumer prices through ~early 2024
  2024-01: Finance Minister Smotrich removed Lieberman excise cut (war budget);
           prices resumed market-driven path
  2024-06: H1 2024 peak at NIS 7.90
  2026-05: New all-time record — NIS 8.32/L (exceeds 2012 record of NIS 8.25)

NOTE: Only one price column (gasoline_95) — diesel and 98 octane are
      unregulated in Israel and have no official historical price series.
      Full-service surcharge (+NIS 0.22/L as of 2026) is NOT included.

Sources: Israeli Ministry of Energy and Infrastructure (gov.il),
         Globes English (en.globes.co.il), Times of Israel,
         Israeli Financial News / IFI Today (ifi.today)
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
# Israeli Ministry of Energy official maximum price, self-service (NIS/litre).
# Date = effective date (1st of month, or 1st working day if 1st falls on Shabbat/holiday).
# Only 95 octane gasoline is tracked — it is the only government-regulated grade.
# Diesel and 98 octane are unregulated in Israel (no official price series).
HEADER = ['date', 'regular']

ROWS = [
    # 2026 — new all-time record (surpassed 2012 record of NIS 8.25)
    ('2026-05-15', 8.32),  # confirmed — Ministry of Energy mid-May; GlobalPetrolPrices May 18
    ('2026-05-01', 8.07),  # confirmed — Ministry of Energy / J-Post May 1
    ('2026-04-01', 8.05),  # confirmed — Ministry of Energy / Times of Israel
    ('2026-01-01', 6.85),  # confirmed — Ministry of Energy (Times of Israel liveblog)
    # 2025
    ('2025-12-01', 7.11),  # confirmed — Ministry of Energy (IFI Today, Nov 30 2025)
    # 2024 — Smotrich removed Lieberman excise cut in early 2024; prices rose sharply
    ('2024-06-01', 7.90),  # confirmed — H1 2024 peak (referenced in Globes, Oct 30 2024)
    ('2024-01-01', 6.94),  # confirmed — Ministry of Energy (referenced in Globes, Oct 30 2024)
    # 2023 — Lieberman temporary excise cut still in effect through early 2024
    ('2023-01-01', 7.10),  # estimated — approximately; excise cut holding prices below market
    # 2022 — Ukraine invasion spike; Lieberman excise cut triggered from ~Aug 2022
    ('2022-07-01', 8.08),  # confirmed — Ministry of Energy; highest since 2012 at the time
    ('2022-03-01', 7.05),  # confirmed — Ministry of Energy (Globes, Feb 27 2022); Ukraine spike
    ('2022-01-01', 6.37),  # calculated — from +NIS 0.34 (Feb) and +NIS 0.34 (Mar) chain to 7.05
    # 2021 — recovering from COVID low
    ('2021-02-01', 5.72),  # confirmed — Ministry of Energy (Globes, Jan 31 2021)
    # 2020 — COVID-era collapse
    ('2020-05-01', 4.79),  # confirmed — absolute historic low; COVID demand collapse
    ('2020-01-01', 6.20),  # estimated — pre-COVID; Brent ~$65/bbl
    # 2019
    ('2019-01-01', 5.83),  # confirmed — Ministry of Energy (Globes, Dec 30 2018)
    # 2018 — 2018 peak driven by Iran sanctions and rising oil
    ('2018-11-01', 6.48),  # calculated — 2018 price peak; Dec fell 0.47 to 6.01, Jan fell 0.18 to 5.83
    ('2018-01-01', 5.95),  # estimated — oil at ~$65/bbl; interpolated
    # 2017
    ('2017-06-01', 5.99),  # confirmed — Ministry of Energy (Globes, May 28 2017)
    ('2017-01-01', 5.65),  # estimated — oil at ~$55/bbl; interpolated
    # 2016 — oil price crash era
    ('2016-09-01', 5.96),  # confirmed — Ministry of Energy (Globes, Aug 30 2016)
    ('2016-01-01', 5.20),  # estimated — oil crash era; Brent ~$30/bbl; multi-year low
]

# Yellow rows (0-based index in ROWS) — estimated/interpolated values
YELLOW_ROWS = [6, 12, 15, 17, 19]
# 6  = Jan 2023 (estimated; Lieberman excise cut context, no direct source)
# 12 = Jan 2020 (estimated pre-COVID; no direct source)
# 15 = Jan 2018 (estimated; interpolated from context)
# 17 = Jan 2017 (estimated; interpolated from context)
# 19 = Jan 2016 (estimated; oil crash era; no direct source)

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('israel')
        print("Found existing Israel sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Israel sheet...")
        ws = sh.add_worksheet(title='israel', rows=40, cols=4)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:D500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:C{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Israel sheet written — {len(ROWS)} rows + header.")
    print("Prices: NIS/litre. Ministry of Energy official maximum price (self-service).")
    print("Note: Only 95 octane gasoline tracked — it is the only government-regulated grade.")
    print("Note: Diesel and 98 octane are unregulated in Israel; no official price series.")
    print("Note: Full-service surcharge (~NIS 0.22/L) is NOT included in these prices.")
    print("Note: Lieberman excise cut in effect ~Aug 2022 – early 2024 (war budget).")
    print("Note: New all-time record set May 2026 (NIS 8.32), surpassing 2012 record of NIS 8.25.")
    print("Sources: Ministry of Energy (gov.il), Globes English, Times of Israel, IFI Today")

if __name__ == '__main__':
    main()
