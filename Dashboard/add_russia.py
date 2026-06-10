"""
add_russia.py
Creates/overwrites the Russia sheet in the Google Sheet.
Multi-city Rosstat retail pump prices (RUB/litre) by Federal District.

Cities selected — one per Federal District, plus Yakutsk for extreme Far East:
  Moscow       — Central FD; near national average (large market, competition)
  St Petersburg— Northwestern FD; near national avg; diesel slightly above avg
  Krasnodar    — Southern FD; petrol above avg; diesel cheapest (Caucasus proximity)
  Kazan        — Volga FD; consistently cheapest region for petrol
  Yekaterinburg— Ural FD; near-cheapest for petrol; mid-range diesel
  Novosibirsk  — Siberian FD; near national avg petrol; elevated diesel (logistics)
  Vladivostok  — Far Eastern FD; notably above avg; major Pacific port
  Yakutsk      — Far Eastern FD (extreme North); most expensive city in dataset

Pricing structure:
  Russia does not have fixed government pump prices. Prices are market-driven
  but managed via the "damper mechanism" (excise tax subsidy to oil companies)
  which absorbs most global oil price volatility. Regional variation is driven
  by transport/logistics costs and proximity to refineries, not tax differences
  (federal excise tax is uniform nationally).

  Rosstat monitors weekly prices at 1,800+ stations in 279 cities across all
  83 federal subjects. The data is published weekly.

  Regular = AI-95 (RON 95, Euro-5) -- dominant grade
  Premium = AI-98 (RON 98+) -- estimated as regular + RUB 20
  Diesel  = Diesel S10 (DT) -- note: diesel > petrol in Russia (export parity)

  NOTE: premium (AI-98) estimated as regular + RUB 20 throughout.
  NOTE: ALL rows estimated. City prices derived from Federal District averages
  (fuelprices.ru) and national anchors (globalpetrolprices.com/autotraveler.ru).

  City multipliers vs national avg (AI-95 / diesel), confirmed Jun 2026:
    Moscow:        x1.000 / x0.975  |  St Petersburg: x0.993 / x1.025
    Krasnodar:     x1.037 / x0.961  |  Kazan:         x0.970 / x0.965
    Yekaterinburg: x0.977 / x1.009  |  Novosibirsk:   x0.993 / x1.051
    Vladivostok:   x1.057 / x1.115  |  Yakutsk:       x1.160 / x1.230

  Spread (Jun 2026): AI-95 Omsk RUB 62.33 (cheapest) to Kyzyl RUB 81.22 (most
  expensive) -- 30% range. Diesel: Nazran RUB 66.19 to Magadan RUB 93.74 -- 41%.

Key price events:
  2016-02-29: National AI-95 low RUB 36.18 (globalpetrolprices)
  2022-03-09: EUR minimum (RUB crashed post-invasion sanctions)
  2022-10-02: EUR maximum for AI-95 (EUR 0.919) -- RUB brief strength
  2023-09: Export ban (Sep 21-Oct 18) -- wholesale price crisis; retail capped
  2025-09: AI-95 wholesale hit 82,380 RUB/ton; retail surged 50%+ since Jan 2025
  2026-06-02: National all-time high -- AI-95 RUB 69.18, diesel RUB 78.91

Currency: RUB (Russian Rouble) per litre.

Sources:
  fuelprices.ru -- Federal District breakdowns (weekly, Rosstat-based)
  globalpetrolprices.com/Russia -- national anchors
  autotraveler.ru/en/russia -- trend data and historical context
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

# ── Data (latest first) ──────────────────────────────────────────────────────
# Rosstat city-level pump prices (RUB/litre).
# city = city name (Federal District proxy).
# regular = AI-95; premium = AI-98 est. as regular + RUB 20; diesel = DT S10.
# ALL ROWS ESTIMATED -- derived from Federal District averages (fuelprices.ru)
# and national anchors using confirmed city multipliers.
HEADER = ['date', 'city', 'regular', 'premium', 'diesel']

# Helper: national avg -> city prices using confirmed multipliers
# AI-95: Msk x1.000, SPb x0.993, Krd x1.037, Kzn x0.970, Ekb x0.977, Nvs x0.993, Vvo x1.057, Ykt x1.160
# Diesel: Msk x0.975, SPb x1.025, Krd x0.961, Kzn x0.965, Ekb x1.009, Nvs x1.051, Vvo x1.115, Ykt x1.230

ROWS = [
    # 2026-06-02 -- national AI-95 RUB 69.18, diesel 78.91 (autotraveler ATH confirmed)
    ('2026-06-02', 'Moscow',        69.18, 89.18, 76.94),
    ('2026-06-02', 'St Petersburg', 68.69, 88.69, 80.88),
    ('2026-06-02', 'Krasnodar',     71.72, 91.72, 75.83),
    ('2026-06-02', 'Kazan',         67.10, 87.10, 76.15),
    ('2026-06-02', 'Yekaterinburg', 67.59, 87.59, 79.60),
    ('2026-06-02', 'Novosibirsk',   68.69, 88.69, 82.94),
    ('2026-06-02', 'Vladivostok',   73.12, 93.12, 87.98),
    ('2026-06-02', 'Yakutsk',       80.25, 100.25, 97.06),
    # 2026-02-09 -- national AI-95 RUB 67.32, diesel 77.02 (globalpetrolprices confirmed)
    ('2026-02-09', 'Moscow',        67.32, 87.32, 75.09),
    ('2026-02-09', 'St Petersburg', 66.85, 86.85, 78.95),
    ('2026-02-09', 'Krasnodar',     69.81, 89.81, 74.04),
    ('2026-02-09', 'Kazan',         65.30, 85.30, 74.32),
    ('2026-02-09', 'Yekaterinburg', 65.77, 85.77, 77.72),
    ('2026-02-09', 'Novosibirsk',   66.85, 86.85, 80.97),
    ('2026-02-09', 'Vladivostok',   71.16, 91.16, 85.88),
    ('2026-02-09', 'Yakutsk',       78.09, 98.09, 94.74),
    # 2026-01-09 -- national AI-95 RUB 67.11, diesel 76.64 (globalpetrolprices confirmed)
    ('2026-01-09', 'Moscow',        67.11, 87.11, 74.72),
    ('2026-01-09', 'St Petersburg', 66.64, 86.64, 78.56),
    ('2026-01-09', 'Krasnodar',     69.58, 89.58, 73.67),
    ('2026-01-09', 'Kazan',         65.10, 85.10, 73.98),
    ('2026-01-09', 'Yekaterinburg', 65.56, 85.56, 77.33),
    ('2026-01-09', 'Novosibirsk',   66.64, 86.64, 80.57),
    ('2026-01-09', 'Vladivostok',   70.93, 90.93, 85.45),
    ('2026-01-09', 'Yakutsk',       77.85, 97.85, 94.27),
    # 2025-11-09 -- national AI-95 RUB 66.49, diesel 74.04 (globalpetrolprices confirmed)
    ('2025-11-09', 'Moscow',        66.49, 86.49, 72.19),
    ('2025-11-09', 'St Petersburg', 66.02, 86.02, 75.89),
    ('2025-11-09', 'Krasnodar',     68.95, 88.95, 71.19),
    ('2025-11-09', 'Kazan',         64.50, 84.50, 71.45),
    ('2025-11-09', 'Yekaterinburg', 64.96, 84.96, 74.74),
    ('2025-11-09', 'Novosibirsk',   66.02, 86.02, 77.84),
    ('2025-11-09', 'Vladivostok',   70.28, 90.28, 82.55),
    ('2025-11-09', 'Yakutsk',       77.13, 97.13, 91.07),
    # 2025-09-08 -- national AI-95 ~RUB 63.50 est (Sep 2025 new highs)
    ('2025-09-08', 'Moscow',        63.50, 83.50, 61.91),
    ('2025-09-08', 'St Petersburg', 63.06, 83.06, 65.09),
    ('2025-09-08', 'Krasnodar',     65.85, 85.85, 61.07),
    ('2025-09-08', 'Kazan',         61.60, 81.60, 61.31),
    ('2025-09-08', 'Yekaterinburg', 62.04, 82.04, 64.10),
    ('2025-09-08', 'Novosibirsk',   63.06, 83.06, 66.74),
    ('2025-09-08', 'Vladivostok',   67.12, 87.12, 70.80),
    ('2025-09-08', 'Yakutsk',       73.66, 93.66, 78.10),
    # 2025-02-09 -- national AI-95 RUB 60.25, diesel 70.28 (globalpetrolprices confirmed)
    ('2025-02-09', 'Moscow',        60.25, 80.25, 68.52),
    ('2025-02-09', 'St Petersburg', 59.83, 79.83, 72.04),
    ('2025-02-09', 'Krasnodar',     62.48, 82.48, 67.54),
    ('2025-02-09', 'Kazan',         58.44, 78.44, 67.82),
    ('2025-02-09', 'Yekaterinburg', 58.86, 78.86, 70.91),
    ('2025-02-09', 'Novosibirsk',   59.83, 79.83, 73.86),
    ('2025-02-09', 'Vladivostok',   63.68, 83.68, 78.36),
    ('2025-02-09', 'Yakutsk',       69.89, 89.89, 86.44),
    # 2024-07-01 -- national AI-95 ~RUB 55.50 est
    ('2024-07-01', 'Moscow',        55.50, 75.50, 63.61),
    ('2024-07-01', 'St Petersburg', 55.11, 75.11, 66.95),
    ('2024-07-01', 'Krasnodar',     57.55, 77.55, 62.73),
    ('2024-07-01', 'Kazan',         53.84, 73.84, 63.23),
    ('2024-07-01', 'Yekaterinburg', 54.22, 74.22, 65.91),
    ('2024-07-01', 'Novosibirsk',   55.11, 75.11, 68.72),
    ('2024-07-01', 'Vladivostok',   58.66, 78.66, 72.80),
    ('2024-07-01', 'Yakutsk',       64.38, 84.38, 80.26),
    # 2024-01-08 -- national AI-95 ~RUB 54.00 est
    ('2024-01-08', 'Moscow',        54.00, 74.00, 61.88),
    ('2024-01-08', 'St Petersburg', 53.62, 73.62, 65.13),
    ('2024-01-08', 'Krasnodar',     56.00, 76.00, 61.03),
    ('2024-01-08', 'Kazan',         52.38, 72.38, 61.52),
    ('2024-01-08', 'Yekaterinburg', 52.76, 72.76, 64.14),
    ('2024-01-08', 'Novosibirsk',   53.62, 73.62, 66.89),
    ('2024-01-08', 'Vladivostok',   57.08, 77.08, 70.83),
    ('2024-01-08', 'Yakutsk',       62.64, 82.64, 78.11),
    # 2023-09-18 -- national AI-95 ~RUB 58.00 est (Sep 2023 crisis peak)
    ('2023-09-18', 'Moscow',        58.00, 78.00, 66.45),
    ('2023-09-18', 'St Petersburg', 57.59, 77.59, 69.90),
    ('2023-09-18', 'Krasnodar',     60.15, 80.15, 65.56),
    ('2023-09-18', 'Kazan',         56.26, 76.26, 66.00),
    ('2023-09-18', 'Yekaterinburg', 56.67, 76.67, 68.88),
    ('2023-09-18', 'Novosibirsk',   57.59, 77.59, 71.81),
    ('2023-09-18', 'Vladivostok',   61.31, 81.31, 76.05),
    ('2023-09-18', 'Yakutsk',       67.28, 87.28, 83.89),
    # 2023-01-02 -- national AI-95 ~RUB 52.50 est
    ('2023-01-02', 'Moscow',        52.50, 72.50, 60.45),
    ('2023-01-02', 'St Petersburg', 52.13, 72.13, 63.59),
    ('2023-01-02', 'Krasnodar',     54.44, 74.44, 59.66),
    ('2023-01-02', 'Kazan',         50.93, 70.93, 60.03),
    ('2023-01-02', 'Yekaterinburg', 51.29, 71.29, 62.69),
    ('2023-01-02', 'Novosibirsk',   52.13, 72.13, 65.33),
    ('2023-01-02', 'Vladivostok',   55.49, 75.49, 69.20),
    ('2023-01-02', 'Yakutsk',       60.90, 80.90, 76.31),
    # 2022-10-02 -- national AI-95 ~RUB 52.00 est (EUR max date)
    ('2022-10-02', 'Moscow',        52.00, 72.00, 60.98),
    ('2022-10-02', 'St Petersburg', 51.64, 71.64, 64.13),
    ('2022-10-02', 'Krasnodar',     53.92, 73.92, 60.09),
    ('2022-10-02', 'Kazan',         50.44, 70.44, 60.57),
    ('2022-10-02', 'Yekaterinburg', 50.80, 70.80, 63.21),
    ('2022-10-02', 'Novosibirsk',   51.64, 71.64, 65.87),
    ('2022-10-02', 'Vladivostok',   54.98, 74.98, 69.77),
    ('2022-10-02', 'Yakutsk',       60.32, 80.32, 76.94),
    # 2022-01-03 -- national AI-95 ~RUB 49.50 est (pre-invasion)
    ('2022-01-03', 'Moscow',        49.50, 69.50, 57.54),
    ('2022-01-03', 'St Petersburg', 49.15, 69.15, 60.53),
    ('2022-01-03', 'Krasnodar',     51.32, 71.32, 56.73),
    ('2022-01-03', 'Kazan',         48.02, 68.02, 56.93),
    ('2022-01-03', 'Yekaterinburg', 48.36, 68.36, 59.53),
    ('2022-01-03', 'Novosibirsk',   49.15, 69.15, 62.15),
    ('2022-01-03', 'Vladivostok',   52.34, 72.34, 65.82),
    ('2022-01-03', 'Yakutsk',       57.42, 77.42, 72.57),
    # 2021-01-04 -- national AI-95 ~RUB 45.50 est
    ('2021-01-04', 'Moscow',        45.50, 65.50, 53.64),
    ('2021-01-04', 'St Petersburg', 45.18, 65.18, 56.40),
    ('2021-01-04', 'Krasnodar',     47.18, 67.18, 52.87),
    ('2021-01-04', 'Kazan',         44.14, 64.14, 53.12),
    ('2021-01-04', 'Yekaterinburg', 44.45, 64.45, 55.50),
    ('2021-01-04', 'Novosibirsk',   45.18, 65.18, 57.93),
    ('2021-01-04', 'Vladivostok',   48.11, 68.11, 61.40),
    ('2021-01-04', 'Yakutsk',       52.78, 72.78, 67.65),
    # 2020-01-06 -- national AI-95 ~RUB 45.50 est
    ('2020-01-06', 'Moscow',        45.50, 65.50, 53.64),
    ('2020-01-06', 'St Petersburg', 45.18, 65.18, 56.40),
    ('2020-01-06', 'Krasnodar',     47.18, 67.18, 52.87),
    ('2020-01-06', 'Kazan',         44.14, 64.14, 53.12),
    ('2020-01-06', 'Yekaterinburg', 44.45, 64.45, 55.50),
    ('2020-01-06', 'Novosibirsk',   45.18, 65.18, 57.93),
    ('2020-01-06', 'Vladivostok',   48.11, 68.11, 61.40),
    ('2020-01-06', 'Yakutsk',       52.78, 72.78, 67.65),
    # 2019-01-07 -- national AI-95 ~RUB 45.00 est
    ('2019-01-07', 'Moscow',        45.00, 65.00, 52.20),
    ('2019-01-07', 'St Petersburg', 44.69, 64.69, 54.90),
    ('2019-01-07', 'Krasnodar',     46.67, 66.67, 51.49),
    ('2019-01-07', 'Kazan',         43.65, 63.65, 51.73),
    ('2019-01-07', 'Yekaterinburg', 43.97, 63.97, 54.02),
    ('2019-01-07', 'Novosibirsk',   44.69, 64.69, 56.43),
    ('2019-01-07', 'Vladivostok',   47.57, 67.57, 59.78),
    ('2019-01-07', 'Yakutsk',       52.20, 72.20, 65.90),
    # 2018-01-08 -- national AI-95 ~RUB 41.50 est
    ('2018-01-08', 'Moscow',        41.50, 61.50, 49.93),
    ('2018-01-08', 'St Petersburg', 41.21, 61.21, 52.54),
    ('2018-01-08', 'Krasnodar',     43.04, 63.04, 49.25),
    ('2018-01-08', 'Kazan',         40.26, 60.26, 49.49),
    ('2018-01-08', 'Yekaterinburg', 40.55, 60.55, 51.69),
    ('2018-01-08', 'Novosibirsk',   41.21, 61.21, 53.99),
    ('2018-01-08', 'Vladivostok',   43.87, 63.87, 57.20),
    ('2018-01-08', 'Yakutsk',       48.14, 68.14, 63.08),
    # 2016-02-29 -- national AI-95 RUB 36.18 (globalpetrolprices min confirmed)
    ('2016-02-29', 'Moscow',        36.18, 56.18, 34.62),
    ('2016-02-29', 'St Petersburg', 35.92, 55.92, 36.41),
    ('2016-02-29', 'Krasnodar',     37.52, 57.52, 34.04),
    ('2016-02-29', 'Kazan',         35.09, 55.09, 34.23),
    ('2016-02-29', 'Yekaterinburg', 35.35, 55.35, 35.76),
    ('2016-02-29', 'Novosibirsk',   35.92, 55.92, 37.32),
    ('2016-02-29', 'Vladivostok',   38.23, 58.23, 39.60),
    ('2016-02-29', 'Yakutsk',       41.97, 61.97, 43.65),
]

# ALL rows estimated (yellow)
YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('russia')
        print("Found existing Russia sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Russia sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='russia', rows=200, cols=6)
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
    ws.format('C2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})
    time.sleep(0.5)
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:E{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'\n✅ Russia sheet written — {len(ROWS)} rows + header.')
    print(f'   8 cities x {len(ROWS) // 8} date periods. All rows estimated (yellow).')
    print('Prices: RUB/litre. Cities: Moscow, St Petersburg, Krasnodar, Kazan,')
    print('        Yekaterinburg, Novosibirsk, Vladivostok, Yakutsk.')
    print('NOTE: City prices derived from Rosstat Federal District averages (fuelprices.ru).')
    print('NOTE: regular = AI-95; premium = AI-98 est. as regular + RUB 20.')
    print('NOTE: Diesel > petrol in Russia (export parity pricing).')
    print('National ATH (Jun 2, 2026): AI-95 RUB 69.18 | Diesel RUB 78.91.')
    print('Spread (Jun 2026): AI-95 RUB 62.33 (Omsk) to 81.22 (Kyzyl) -- 30% range.')
    print('Sources: fuelprices.ru | globalpetrolprices.com | autotraveler.ru')

if __name__ == '__main__':
    main()
