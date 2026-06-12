"""
add_timorleste.py
Creates/overwrites the Timor-Leste sheet in the Google Sheet.
Prices are USD/litre at Pertamina International Timor S.A. (Dili)
as a representative reference station.

Timor-Leste fuel pricing history:
  Timor-Leste uses the US Dollar (USD) as its official currency.
  Fuel prices are NOT set by a single national decree; instead, the
  Autoridade Nacional do Petróleo e Minerais (ANPM, formerly ANP) publishes
  daily per-station prices. In practice, most Dili stations (Pertamina,
  Timor Oil & Gas, TPAS) cluster around the same price, with small variations.

  The dominant operator is Pertamina International Timor S.A. (a subsidiary
  of Indonesia's Pertamina), which has the widest distribution network across
  Dili and is the consistently tracked station in ANP/ANPM archives. Their
  prices are used as the representative national reference in this sheet.

  Price drivers:
    - Timor-Leste imports all refined fuel; prices track Singapore MOPS +
      freight + import duties. No domestic refining.
    - ANPM publishes regulated maximum prices; the market moves with global
      crude/product benchmarks, plus freight premiums to Dili port.
    - In 2022, fuel prices surged with the Russia-Ukraine war spike in
      global energy markets.
    - In late 2023, prices rose ~10–15% following continued MOPS strength.
    - In early 2026, a further hike followed disruptions related to the
      Iran-Israel war and Strait of Hormuz insurance cost surges.

  Key timeline:

  2014 — Oil-price-spike era:
    Diesel reached ~$1.60/L (global crude near $110/bbl before mid-2014 crash).
    Petrol similar; exact figures not tracked in available ANPM archives for
    this era.

  2016 — Post-crash recovery:
    Prices at ~$1.10/L petrol, ~$0.80/L diesel after the 2015–2016 oil
    price crash (~$35–54/bbl average). Approximate; based on World Bank
    annual transport fuel price data.

  2018 — Crude recovery:
    Crude recovered to ~$71/bbl (Brent annual average); Dili prices recovered
    to ~$1.25/L petrol, ~$1.05/L diesel. Estimated — ANPM archives for this
    period not directly accessible via search indices.

  2020 — COVID oil crash:
    Brent averaged ~$42/bbl for the year; lowest prices since 2016.
    Estimated ~$0.90/L petrol, ~$0.75/L diesel. Estimated — ANPM archives
    for 2020 not directly confirmed.

  Jul 28, 2022 — Russia-Ukraine war spike:
    Pertamina Dili: petrol $1.52/L, diesel $1.68/L. Diesel premium over
    petrol reflects global gasoil crack spread widening post-Ukraine.
    Confirmed — ANP daily prices page (direct fetch).

  Jul 19, 2023 — Post-spike decline:
    Pertamina Dili: petrol $1.13/L, diesel $1.15/L.
    Confirmed — ANP Pertamina station daily price page.

  Oct 1, 2023 — Partial recovery:
    Petrol $1.28/L, diesel $1.35/L — rise of >10% from Jul 2023 lows.
    Confirmed — TATOLI (Timor-Leste state news agency) Oct 2023.

  Mar 15, 2025 — Mid-2025 level:
    Pertamina Dili: petrol $1.15/L, diesel $1.21/L.
    Confirmed — ANP Pertamina station daily price page (direct fetch).

  Mar 1, 2026 — Iran war / Hormuz disruption hike (effective late Feb 2026):
    Pertamina Dili: petrol $1.23/L, diesel $1.40/L.
    The diesel jump (+$0.19 from $1.21) reflects higher gasoil freight
    premiums and insurance costs on Timor-bound tankers.
    Confirmed — plataformamedia.com / ANP (Mar 2026).

FUEL TYPES:
  petrol  — regular unleaded (RON 90/92; 'bensin' locally); Pertamina Dili price
  diesel  — auto diesel (solar); Pertamina Dili price

NOTE: Prices in USD/litre to 2 decimal places.

Key events:
  ~2016:      $1.10/$0.80 petrol/diesel (post-2015 oil crash)
  ~2018:      $1.25/$1.05 (crude recovery; estimated)
  ~2020:      $0.90/$0.75 (COVID oil crash; estimated)
  2022-07-28: $1.52/$1.68 (Russia-Ukraine war spike)
  2023-07-19: $1.13/$1.15 (post-spike decline; Pertamina Dili)
  2023-10-01: $1.28/$1.35 (partial recovery; TATOLI)
  2025-03-15: $1.15/$1.21 (Pertamina Dili direct)
  2026-03-01: $1.23/$1.40 (Iran war / Hormuz disruption hike)

Sources: ANP/ANPM daily prices (direct fetch), plataformamedia.com (Mar 2026),
         TATOLI (Oct 2023), World Bank transport fuel price data,
         GlobalPetrolPrices.com/Timor-Leste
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
# Pertamina International Timor S.A. (Dili) representative prices, USD/litre.
# Used as consistent reference station across ANP/ANPM daily price archives.
HEADER = ['date', 'entry', 'diesel']

ROWS = [
    # 2026 — Iran war / Hormuz disruption hike (effective late Feb 2026)
    ('2026-03-01', 1.23, 1.40),  # confirmed — plataformamedia.com / ANP Mar 2026

    # Mar 2025 — stable mid-2025 level
    ('2025-03-15', 1.15, 1.21),  # confirmed — ANP Pertamina Dili daily price page

    # Oct 2023 — partial recovery from Jul 2023 lows (~10% rise from Jul)
    ('2023-10-01', 1.28, 1.35),  # confirmed — TATOLI Oct 2023

    # Jul 2023 — post-Ukraine-war-spike decline; price normalisation
    ('2023-07-19', 1.13, 1.15),  # confirmed — ANP Pertamina Dili daily price page

    # Jul 2022 — Russia-Ukraine war spike; diesel premium from gasoil crack spread
    ('2022-07-28', 1.52, 1.68),  # confirmed — ANP daily prices page (direct fetch)

    # ~2020 — COVID oil crash (Brent avg ~$42/bbl)
    ('2020-01-01', 0.90, 0.75),  # estimated — ANPM 2020 archives not directly confirmed

    # ~2018 — crude price recovery (Brent avg ~$71/bbl)
    ('2018-01-01', 1.25, 1.05),  # estimated — ANPM 2018 archives not directly confirmed

    # ~2016 — post-2015 oil crash low (Brent avg ~$45/bbl)
    ('2016-01-01', 1.10, 0.80),  # estimated — World Bank transport fuel price data
]

# Yellow rows (0-based index in ROWS) — estimated/interpolated values
YELLOW_ROWS = [5, 6, 7]
# 5 = 2020-01-01 — COVID oil crash estimate; ANPM 2020 archives not directly accessible
# 6 = 2018-01-01 — crude recovery estimate; ANPM 2018 archives not directly accessible
# 7 = 2016-01-01 — World Bank annual average; exact date and price approximate

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('timor_leste')
        print("Found existing Timor-Leste sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Timor-Leste sheet...")
        ws = sh.add_worksheet(title='timor_leste', rows=20, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)

    ws.format('A1:E500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:C{i+2}', yellow)
        time.sleep(0.3)

    print(f"\n✅ Timor-Leste sheet written — {len(ROWS)} rows + header.")
    print("Prices: USD/litre. Pertamina International Timor S.A. (Dili) representative prices.")
    print("Note: Not a single national price — ANP/ANPM publishes per-station daily prices.")
    print("Note: Pertamina Dili used as consistent reference station across ANP archives.")
    print("Note: 2016, 2018, 2020 rows are estimated — marked yellow.")
    print("Note: 2026-03-01 hike driven by Iran war / Strait of Hormuz insurance cost surges.")
    print("Sources: ANP/ANPM daily prices, plataformamedia.com, TATOLI, World Bank, GPP/Timor-Leste")

if __name__ == '__main__':
    main()
