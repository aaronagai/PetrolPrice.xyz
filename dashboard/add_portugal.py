"""
add_portugal.py
Creates/overwrites the Portugal sheet in the Google Sheet.
Prices are European Commission Weekly Oil Bulletin national average
pump prices for Portugal, in EUR per litre.

Portugal fuel pricing structure:
  There is no government-set maximum pump price in Portugal. Prices are
  fully market-driven. The EC surveys prices weekly (Monday) and Portugal
  reports Euro 95 and diesel as national averages.

  Grades tracked:
    Gasolina 95 (Euro 95, E5/E10) — standard petrol → 'regular'
    Gasolina 98 (Euro 98, E5)     — premium grade; ~15 cpl above 95 → 'premium'
    Gasóleo (Diesel)              — standard auto diesel → 'diesel'

  NOTE: Gasolina 98 premium values are estimated as regular + EUR 0.15.
  The EC Oil Bulletin publishes Euro 95 and diesel only for Portugal.

  Portugal ranks #21 of 27 EU countries — above EU average, and
  significantly more expensive than neighbouring Spain (#4 of 27).
  The Spain-Portugal gap (22.5% on petrol as of May 2026) is one of
  the largest between two bordering EU nations, driven entirely by
  taxation: Portugal levies VAT at 23% vs Spain's 10%, and applies
  an additional ISP levy (Imposto sobre os Produtos Petrolíferos e
  Energéticos) on top of standard excise. Total tax share: ~48%.

  Mainland Portugal prices are tracked. The Azores and Madeira have
  lower fuel prices due to regional tax reductions but are not covered
  separately in the EC Oil Bulletin national average.

Key price events:
  2020: COVID demand collapse — E95 fell to ~€1.00/L (all-time low)
  2022-06: Ukraine war peak — E95 ~€1.98/L; diesel ~€1.97/L
  2022: Government introduced temporary ISP reductions to cushion spike
  2025: Broadly stable — E95 avg €1.707/L; diesel avg €1.578/L
  2026-04-06: Hormuz crisis — diesel all-time high €2.131/L; E95 €1.938/L
  2026-05-25: E95 €2.023/L; diesel €1.958/L (EC Oil Bulletin confirmed)

Currency: Euro (EUR, €). All prices EC Oil Bulletin confirmed unless noted.

Sources:
  European Commission Weekly Oil Bulletin (energy.ec.europa.eu)
  fuel-prices.eu/Portugal (CC BY 4.0) — 52-week history confirmed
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
# EC Oil Bulletin — Portugal national average (EUR/litre, tax inclusive).
# Date = Monday of the survey week.
# regular = Gasolina 95 (Euro 95); premium = Gasolina 98 est. as regular + 0.15;
# diesel = Gasóleo.
# Rows 0–51: confirmed from EC Oil Bulletin via fuel-prices.eu (52-week history).
# Rows 52+: estimated from yearly averages and key event anchors.
HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    # ── Confirmed: 52-week history (EC Oil Bulletin via fuel-prices.eu) ─────────
    ('2026-05-25', 2.023, 2.173, 1.958),
    ('2026-05-18', 2.009, 2.159, 1.954),
    ('2026-05-11', 1.979, 2.129, 1.968),
    ('2026-05-04', 1.990, 2.140, 2.028),
    ('2026-04-27', 1.927, 2.077, 1.958),
    ('2026-04-20', 1.899, 2.049, 1.980),
    ('2026-04-13', 1.911, 2.061, 2.083),
    ('2026-04-06', 1.938, 2.088, 2.131),  # diesel all-time high
    ('2026-03-30', 1.917, 2.067, 2.072),
    ('2026-03-23', 1.922, 2.072, 2.046),
    ('2026-03-16', 1.849, 1.999, 1.915),
    ('2026-03-09', 1.776, 1.926, 1.817),
    ('2026-03-02', 1.703, 1.853, 1.630),
    ('2026-02-23', 1.686, 1.836, 1.600),
    ('2026-02-16', 1.684, 1.834, 1.582),
    ('2026-02-09', 1.674, 1.824, 1.586),
    ('2026-02-02', 1.665, 1.815, 1.585),
    ('2026-01-26', 1.665, 1.815, 1.573),
    ('2026-01-19', 1.663, 1.813, 1.556),
    ('2026-01-12', 1.659, 1.809, 1.537),
    ('2026-01-05', 1.656, 1.806, 1.534),
    ('2025-12-29', 1.654, 1.804, 1.526),
    ('2025-12-22', 1.651, 1.801, 1.525),
    ('2025-12-15', 1.679, 1.829, 1.552),
    ('2025-12-08', 1.700, 1.850, 1.579),
    ('2025-12-01', 1.709, 1.859, 1.604),
    ('2025-11-24', 1.723, 1.873, 1.632),
    ('2025-11-17', 1.732, 1.882, 1.609),
    ('2025-11-10', 1.706, 1.856, 1.604),
    ('2025-11-03', 1.703, 1.853, 1.584),
    ('2025-10-27', 1.686, 1.836, 1.542),
    ('2025-10-20', 1.697, 1.847, 1.527),
    ('2025-10-13', 1.698, 1.848, 1.543),
    ('2025-10-06', 1.701, 1.851, 1.553),
    ('2025-09-29', 1.707, 1.857, 1.572),
    ('2025-09-22', 1.716, 1.866, 1.568),
    ('2025-09-15', 1.710, 1.860, 1.561),
    ('2025-09-08', 1.711, 1.861, 1.565),
    ('2025-09-01', 1.698, 1.848, 1.548),
    ('2025-08-25', 1.697, 1.847, 1.545),
    ('2025-08-18', 1.692, 1.842, 1.540),
    ('2025-08-11', 1.696, 1.846, 1.559),
    ('2025-08-04', 1.704, 1.854, 1.588),
    ('2025-07-28', 1.681, 1.831, 1.593),
    ('2025-07-21', 1.689, 1.839, 1.599),
    ('2025-07-14', 1.690, 1.840, 1.604),
    ('2025-07-07', 1.675, 1.825, 1.573),
    ('2025-06-30', 1.694, 1.844, 1.577),
    ('2025-06-23', 1.715, 1.865, 1.602),
    ('2025-06-16', 1.693, 1.843, 1.535),
    ('2025-06-09', 1.679, 1.829, 1.518),
    ('2025-06-02', 1.676, 1.826, 1.514),
    # ── Estimated: historical quarterly anchors ──────────────────────────────
    ('2025-01-06', 1.680, 1.830, 1.540),  # estimated — Q1 2025 (annual avg 1.707/1.578)
    ('2024-07-01', 1.715, 1.865, 1.580),  # estimated — mid-2024 (annual avg 1.716/1.581)
    ('2024-01-08', 1.718, 1.868, 1.582),  # estimated — Jan 2024
    ('2023-07-03', 1.720, 1.870, 1.590),  # estimated — mid-2023 (annual avg 1.719/1.589)
    ('2023-01-02', 1.820, 1.970, 1.700),  # estimated — Jan 2023 (post-2022 descent)
    ('2022-09-26', 1.900, 2.050, 1.840),  # estimated — elevated post-peak
    ('2022-06-06', 1.980, 2.130, 1.970),  # estimated — Ukraine war peak (with ISP reduction)
    ('2022-01-03', 1.700, 1.850, 1.620),  # estimated — pre-Ukraine Jan 2022 (2022 avg 1.847/1.796)
    ('2021-01-04', 1.520, 1.670, 1.320),  # estimated — COVID recovery (2021 avg 1.622/1.426)
    ('2020-05-04', 1.260, 1.410, 1.120),  # estimated — COVID low (2020 avg 1.389/1.244)
    ('2019-01-07', 1.460, 1.610, 1.330),  # estimated — pre-COVID (2019 avg 1.491/1.361)
]

# 0-based indices that are estimated (yellow highlighting)
YELLOW_ROWS = list(range(52, len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('portugal')
        print("Found existing Portugal sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Portugal sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='portugal', rows=100, cols=6)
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
    print(f'\n✅ Portugal sheet written — {len(ROWS)} rows + header.')
    print(f'   {confirmed} rows confirmed (EC Oil Bulletin); {len(YELLOW_ROWS)} rows estimated.')
    print('Prices: EUR/litre. EC Oil Bulletin national average (mainland Portugal).')
    print('NOTE: Azores and Madeira have lower prices (regional tax reductions) — not separately tracked.')
    print('NOTE: premium (Gasolina 98) estimated as regular + EUR 0.15; no official EC series.')
    print('NOTE: 23% VAT — same as Ireland, explains large gap vs neighbouring Spain (10% VAT).')
    print('Sources: energy.ec.europa.eu | fuel-prices.eu/Portugal')

if __name__ == '__main__':
    main()
