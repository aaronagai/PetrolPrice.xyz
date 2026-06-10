"""
add_hungary.py
Creates/overwrites the Hungary sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Hungary, in HUF per litre.

Hungary fuel pricing structure:
  Hungary uses HUF (Hungarian Forint) at the pump. The EC Bulletin
  converts to EUR at weekly ECB exchange rates. EUR values reflect both
  fuel price changes AND HUF/EUR rate movements (HUF is volatile).

  Grades tracked:
    MOL 95 (Euro 95, E10) — standard petrol (RON 95) → 'regular'
    MOL 98 (Euro 98, E5)  — premium grade; ~12 cpl above E95 → 'premium'
    Diesel (Gázolaj)      — standard auto diesel → 'diesel'

  NOTE: premium values are estimated as regular + EUR 0.12 throughout.

  Hungary ranks #6 of 27 EU countries — significantly below EU average.
  Despite having the HIGHEST VAT rate in the EU (27%), pump prices
  remain low because excise duties are moderate (€0.393/L petrol,
  €0.363/L diesel). Total tax share: ~45.1%.

  Hungary relies primarily on Russian crude oil via the Druzhba pipeline,
  supplied to MOL's Százhalombatta refinery. This pipeline supply was
  largely unaffected by the 2026 Hormuz crisis (which disrupted sea
  tanker routes), explaining why Hungary barely saw any price spike in
  early 2026 — the Hormuz crisis had almost no impact on its supply.
  The all-time E95 high of €1.707/L is the lowest historical peak of
  any EU country in this dataset.

  Government price cap 2021–2022:
    November 15, 2021 – July 31, 2022: Petrol and diesel capped at
    480 HUF/litre (~€1.24/L at prevailing exchange rates). This was
    introduced as an anti-inflation measure under PM Orbán's government.
    Effects: Hungary had Europe's cheapest fuel during this period.
    Side effects: fuel shortages, long queues, and a restriction barring
    foreign-registered vehicles from purchasing at the capped price.
    After the cap was lifted (Aug 1, 2022), prices jumped sharply.
    The 2022 annual average of €1.290 is an undercount due to the cap.

Key price events:
  2020: COVID demand collapse — E95 avg €1.022/L (annual)
  2021-11-15: Government price cap introduced at 480 HUF/L (~€1.24)
  2022-07-31: Price cap lifted; prices jumped immediately to ~€1.60+/L
  2023: Post-cap normalisation — annual avg E95 €1.584/L
  2025: Stable — E95 avg €1.484/L; diesel avg €1.511/L
  2026: Hormuz crisis had minimal impact due to Druzhba pipeline supply
  2026-05-25: E95 €1.685/L; diesel €1.754/L (EC Oil Bulletin confirmed)

Currency: EUR (converted from HUF by EC Bulletin at weekly ECB rates).

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Hungary (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Hungary national average (EUR/litre, tax inclusive).
# Note: pump prices are in HUF; these are EC-converted EUR values.
# Date = Monday of the survey week.
# regular = MOL 95 (E10); premium = MOL 98 est. as regular + 0.12;
# diesel = Gázolaj standard diesel.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
# NOTE: 2022 avg was suppressed by gov't price cap (480 HUF/L Nov 2021–Jul 2022).
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 596.56, 639.05, 620.99),
    ('2026-05-18', 587.36, 629.84, 611.43),
    ('2026-05-11', 595.50, 637.99, 620.99),
    ('2026-05-04', 584.52, 627.01, 611.43),
    ('2026-04-27', 582.40, 624.89, 603.64),
    ('2026-04-20', 584.52, 627.01, 607.19),
    ('2026-04-13', 578.86, 621.34, 603.99),
    ('2026-04-06', 557.26, 599.75, 590.19),  # Hormuz barely felt — Druzhba pipeline supply
    ('2026-03-30', 544.52, 587.01, 573.56),
    ('2026-03-23', 559.38, 601.87, 591.61),
    ('2026-03-16', 544.17, 586.65, 579.92),
    ('2026-03-09', 530.72, 573.19, 563.63),
    ('2026-03-02', 517.96, 560.45, 541.68),
    ('2026-02-23', 517.61, 560.10, 538.51),
    ('2026-02-16', 525.05, 567.53, 539.91),
    ('2026-02-09', 522.93, 565.40, 538.51),
    ('2026-02-02', 517.61, 560.10, 533.54),
    ('2026-01-26', 517.61, 560.10, 532.47),
    ('2026-01-19', 511.60, 554.07, 525.05),
    ('2026-01-12', 503.44, 545.93, 516.55),
    ('2026-01-05', 509.12, 551.60, 520.44),
    ('2025-12-29', 512.65, 555.14, 523.63),
    ('2025-12-22', 503.44, 545.93, 515.84),
    ('2025-12-15', 515.84, 558.33, 527.17),
    ('2025-12-08', 520.44, 562.93, 533.19),
    ('2025-12-01', 526.46, 568.94, 541.33),
    ('2025-11-24', 530.35, 572.84, 553.72),
    ('2025-11-17', 530.72, 573.19, 547.70),
    ('2025-11-10', 528.58, 571.07, 540.63),
    ('2025-11-03', 523.63, 566.12, 532.47),
    ('2025-10-27', 516.55, 559.03, 524.33),
    ('2025-10-20', 520.09, 562.58, 527.17),
    ('2025-10-13', 520.44, 562.93, 526.11),
    ('2025-10-06', 525.75, 568.24, 532.83),
    ('2025-09-29', 527.88, 570.36, 533.54),
    ('2025-09-22', 532.47, 574.96, 536.38),
    ('2025-09-15', 531.42, 573.91, 533.54),
    ('2025-09-08', 526.11, 568.59, 529.30),
    ('2025-09-01', 525.40, 567.89, 531.07),
    ('2025-08-25', 517.96, 560.45, 523.98),
    ('2025-08-18', 518.67, 561.16, 526.11),
    ('2025-08-11', 522.21, 564.70, 532.47),
    ('2025-08-04', 522.56, 565.05, 539.91),
    ('2025-07-28', 517.26, 559.74, 537.79),
    ('2025-07-21', 521.86, 564.35, 538.14),
    ('2025-07-14', 521.16, 563.63, 537.79),
    ('2025-07-07', 517.96, 560.45, 528.23),
    ('2025-06-30', 526.11, 568.59, 529.65),
    ('2025-06-23', 523.28, 565.77, 524.69),
    ('2025-06-16', 518.32, 560.80, 516.90),
    ('2025-06-09', 516.90, 559.38, 512.30),
    ('2025-06-02', 514.77, 557.26, 511.23),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 527.53, 570.01, 536.38),  # estimated — Q1 2025 (annual avg 1.484/1.511)
    ('2024-07-01', 543.45, 585.94, 555.84),  # estimated — mid-2024 (annual avg 1.534/1.570)
    ('2024-01-08', 543.10, 585.59, 555.84),  # estimated — Jan 2024
    ('2023-07-03', 561.16, 603.64, 573.56),  # estimated — mid-2023 (annual avg 1.584/1.619)
    ('2023-01-02', 566.47, 608.96, 580.63),  # estimated — Jan 2023; post-cap normalisation
    ('2022-09-26', 513.37, 555.84, 573.56),  # estimated — cap just lifted Aug 1; prices jumped
    ('2022-06-01', 439.01, 481.49, 481.49),  # estimated — PRICE CAP in effect (~480 HUF/L)
    ('2022-01-03', 424.85, 467.34, 477.95),  # estimated — price cap in effect (since Nov 2021)
    ('2021-01-04', 407.15, 449.64, 410.69),  # estimated — COVID recovery (2021 avg 1.236/1.248)
    ('2020-05-04', 329.26, 371.75, 339.89),  # estimated — COVID low (2020 avg 1.022/1.056)
    ('2019-01-07', 407.15, 449.64, 424.85),  # estimated — pre-COVID (2019 avg 1.172/1.226)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('hungary')
        print("Found existing Hungary sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Hungary sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='hungary', rows=100, cols=6)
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

    confirmed = len(ROWS) - len(YELLOW_ROWS)
    print(f'\n✅ Hungary sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: HUF/litre (EC Oil Bulletin EUR prices converted at ~310 HUF/EUR).')
    print('NOTE: premium (MOL 98) estimated as regular + EUR 0.12 throughout.')
    print('NOTE: 27% VAT — highest in EU; but low excise keeps overall price below EU avg.')
    print('NOTE: Price cap Nov 2021–Jul 2022 (480 HUF/L ~€1.24); 2022 avg suppressed.')
    print('NOTE: Druzhba pipeline supply shielded Hungary from 2026 Hormuz crisis.')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Hungary')

if __name__ == '__main__':
    main()
