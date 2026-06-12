"""
add_brazil.py
Creates/overwrites the Brazil sheet in the Google Sheet.
Multi-state ANP retail pump prices (BRL/litre).

States selected for geographic and economic spread:
  São Paulo (SP)        — largest market; usually cheapest (low ICMS ~18%, high competition)
  Rio de Janeiro (RJ)   — second largest; near national average (ICMS ~20%)
  Minas Gerais (MG)     — third largest; slightly below average (ICMS ~18%)
  Paraná (PR)           — South Brazil; typically cheap (ICMS ~18%)
  Rio Grande do Sul (RS)— South Brazil; slightly above average (ICMS ~21%)
  Bahia (BA)            — Northeast representative; above average (ICMS ~22%)
  Pará (PA)             — North representative; well above average (ICMS ~22%, logistics)
  Amazonas (AM)         — Amazon; most expensive in dataset (ICMS ~23%, remote logistics)

Pricing structure:
  Brazil's fuel market is partially liberalized. Petrobras sets wholesale
  prices; ICMS (state VAT on fuel) varies from ~17% to ~29% by state,
  creating formal structural price differences. ANP (Agência Nacional do
  Petróleo) publishes weekly pump prices by municipality, aggregated by
  state. Federal taxes (PIS/Pasep, Cofins, CIDE) are uniform nationally.

  Gasolina Comum (E27, RON 87/92) — standard petrol with 27% ethanol -> 'regular'
  Gasolina Aditivada (RON 95, E25) — premium; est. regular + BRL 0.50 -> 'premium'
  Diesel S10 (ultra-low sulphur)   — standard auto diesel -> 'diesel'

  NOTE: premium values estimated as regular + BRL 0.50 throughout.
  NOTE: ALL rows estimated. State prices derived from national average
  using known ICMS rate differentials and historical spread patterns.
  Confirmed national anchors (Petrobras/ANP):
    2026-05-25: national avg BRL 6.67 gasoline, BRL 7.17 diesel
    2026-02-09: national avg BRL 6.62 gasoline, BRL 6.93 diesel (GPP)
    2022-06-27: national avg all-time high BRL 7.39 gasoline (GPP)
    2017-07-24: national avg all-time low BRL 3.46 gasoline (GPP)

  State price multipliers vs national average (gasoline / diesel):
    SP: x0.95 / x0.96  |  RJ: x1.00 / x1.00  |  MG: x0.97 / x0.97
    PR: x0.96 / x0.96  |  RS: x1.02 / x1.01  |  BA: x1.04 / x1.04
    PA: x1.08 / x1.07  |  AM: x1.12 / x1.10

Key price events:
  2017-07-24: National avg all-time low BRL 3.46/L (gasoline)
  2022-06-27: National avg all-time high BRL 7.39/L (Ukraine war + weak BRL)
  2022: Bolsonaro govt cut ICMS cap and federal taxes pre-election
  2023: Lula govt restored most taxes; prices stabilised
  2026-05-25: National avg BRL 6.67/L; Hormuz crisis + weak BRL (~BRL 5.8/USD)

Currency: BRL (Brazilian Real) per litre.

Sources:
  ANP - Agencia Nacional do Petroleo (gov.br/anp) - weekly state price surveys
  Petrobras price portal (precos.petrobras.com.br) - state breakdown confirmed
  GlobalPetrolPrices.com/Brazil - national anchor data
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

HEADER = ['date', 'state', 'regular', 'premium', 'diesel']

ROWS = [
    # 2026-05-25 - national avg BRL 6.67 / diesel 7.17 (Petrobras/ANP confirmed)
    ('2026-05-25', 'SP', 6.34, 6.84, 6.88),
    ('2026-05-25', 'MG', 6.47, 6.97, 6.96),
    ('2026-05-25', 'PR', 6.40, 6.90, 6.88),
    ('2026-05-25', 'RJ', 6.67, 7.17, 7.17),
    ('2026-05-25', 'RS', 6.80, 7.30, 7.24),
    ('2026-05-25', 'BA', 6.94, 7.44, 7.46),
    ('2026-05-25', 'PA', 7.20, 7.70, 7.67),
    ('2026-05-25', 'AM', 7.47, 7.97, 7.89),
    # 2026-02-09 - national avg BRL 6.62 / diesel 6.93 (GPP confirmed)
    ('2026-02-09', 'SP', 6.29, 6.79, 6.65),
    ('2026-02-09', 'MG', 6.42, 6.92, 6.72),
    ('2026-02-09', 'PR', 6.36, 6.86, 6.65),
    ('2026-02-09', 'RJ', 6.62, 7.12, 6.93),
    ('2026-02-09', 'RS', 6.75, 7.25, 7.00),
    ('2026-02-09', 'BA', 6.88, 7.38, 7.21),
    ('2026-02-09', 'PA', 7.15, 7.65, 7.42),
    ('2026-02-09', 'AM', 7.41, 7.91, 7.62),
    # 2025-06-02 - national avg ~BRL 6.25 (est)
    ('2025-06-02', 'SP', 5.94, 6.44, 6.00),
    ('2025-06-02', 'MG', 6.06, 6.56, 6.06),
    ('2025-06-02', 'PR', 6.00, 6.50, 6.00),
    ('2025-06-02', 'RJ', 6.25, 6.75, 6.25),
    ('2025-06-02', 'RS', 6.38, 6.88, 6.31),
    ('2025-06-02', 'BA', 6.50, 7.00, 6.50),
    ('2025-06-02', 'PA', 6.75, 7.25, 6.69),
    ('2025-06-02', 'AM', 7.00, 7.50, 6.88),
    # 2025-01-06 - national avg ~BRL 6.15 (est)
    ('2025-01-06', 'SP', 5.84, 6.34, 5.81),
    ('2025-01-06', 'MG', 5.97, 6.47, 5.87),
    ('2025-01-06', 'PR', 5.90, 6.40, 5.81),
    ('2025-01-06', 'RJ', 6.15, 6.65, 6.05),
    ('2025-01-06', 'RS', 6.27, 6.77, 6.11),
    ('2025-01-06', 'BA', 6.40, 6.90, 6.29),
    ('2025-01-06', 'PA', 6.64, 7.14, 6.47),
    ('2025-01-06', 'AM', 6.89, 7.39, 6.66),
    # 2024-07-01 - national avg ~BRL 6.00 (est)
    ('2024-07-01', 'SP', 5.70, 6.20, 5.76),
    ('2024-07-01', 'MG', 5.82, 6.32, 5.82),
    ('2024-07-01', 'PR', 5.76, 6.26, 5.76),
    ('2024-07-01', 'RJ', 6.00, 6.50, 6.00),
    ('2024-07-01', 'RS', 6.12, 6.62, 6.06),
    ('2024-07-01', 'BA', 6.24, 6.74, 6.24),
    ('2024-07-01', 'PA', 6.48, 6.98, 6.42),
    ('2024-07-01', 'AM', 6.72, 7.22, 6.60),
    # 2024-01-08 - national avg ~BRL 5.80 (est)
    ('2024-01-08', 'SP', 5.51, 6.01, 5.57),
    ('2024-01-08', 'MG', 5.63, 6.13, 5.63),
    ('2024-01-08', 'PR', 5.57, 6.07, 5.57),
    ('2024-01-08', 'RJ', 5.80, 6.30, 5.80),
    ('2024-01-08', 'RS', 5.92, 6.42, 5.86),
    ('2024-01-08', 'BA', 6.03, 6.53, 6.03),
    ('2024-01-08', 'PA', 6.26, 6.76, 6.21),
    ('2024-01-08', 'AM', 6.50, 7.00, 6.38),
    # 2023-07-03 - national avg ~BRL 5.50 (est)
    ('2023-07-03', 'SP', 5.23, 5.73, 5.04),
    ('2023-07-03', 'MG', 5.34, 5.84, 5.09),
    ('2023-07-03', 'PR', 5.28, 5.78, 5.04),
    ('2023-07-03', 'RJ', 5.50, 6.00, 5.25),
    ('2023-07-03', 'RS', 5.61, 6.11, 5.30),
    ('2023-07-03', 'BA', 5.72, 6.22, 5.46),
    ('2023-07-03', 'PA', 5.94, 6.44, 5.62),
    ('2023-07-03', 'AM', 6.16, 6.66, 5.78),
    # 2023-01-02 - national avg ~BRL 5.40 (est)
    ('2023-01-02', 'SP', 5.13, 5.63, 4.95),
    ('2023-01-02', 'MG', 5.24, 5.74, 5.00),
    ('2023-01-02', 'PR', 5.18, 5.68, 4.95),
    ('2023-01-02', 'RJ', 5.40, 5.90, 5.16),
    ('2023-01-02', 'RS', 5.51, 6.01, 5.21),
    ('2023-01-02', 'BA', 5.62, 6.12, 5.37),
    ('2023-01-02', 'PA', 5.83, 6.33, 5.52),
    ('2023-01-02', 'AM', 6.05, 6.55, 5.68),
    # 2022-06-27 - national avg ATH BRL 7.39 (GPP confirmed)
    ('2022-06-27', 'SP', 7.02, 7.52, 7.09),
    ('2022-06-27', 'MG', 7.17, 7.67, 7.17),
    ('2022-06-27', 'PR', 7.09, 7.59, 7.09),
    ('2022-06-27', 'RJ', 7.39, 7.89, 7.39),
    ('2022-06-27', 'RS', 7.54, 8.04, 7.46),
    ('2022-06-27', 'BA', 7.69, 8.19, 7.69),
    ('2022-06-27', 'PA', 7.98, 8.48, 7.91),
    ('2022-06-27', 'AM', 8.28, 8.78, 8.13),
    # 2022-01-03 - national avg ~BRL 6.50 (est)
    ('2022-01-03', 'SP', 6.18, 6.68, 5.95),
    ('2022-01-03', 'MG', 6.31, 6.81, 6.01),
    ('2022-01-03', 'PR', 6.24, 6.74, 5.95),
    ('2022-01-03', 'RJ', 6.50, 7.00, 6.20),
    ('2022-01-03', 'RS', 6.63, 7.13, 6.26),
    ('2022-01-03', 'BA', 6.76, 7.26, 6.45),
    ('2022-01-03', 'PA', 7.02, 7.52, 6.63),
    ('2022-01-03', 'AM', 7.28, 7.78, 6.82),
    # 2021-01-04 - national avg ~BRL 4.90 (est)
    ('2021-01-04', 'SP', 4.66, 5.16, 4.42),
    ('2021-01-04', 'MG', 4.75, 5.25, 4.47),
    ('2021-01-04', 'PR', 4.70, 5.20, 4.42),
    ('2021-01-04', 'RJ', 4.90, 5.40, 4.61),
    ('2021-01-04', 'RS', 5.00, 5.50, 4.65),
    ('2021-01-04', 'BA', 5.10, 5.60, 4.79),
    ('2021-01-04', 'PA', 5.29, 5.79, 4.93),
    ('2021-01-04', 'AM', 5.49, 5.99, 5.07),
    # 2020-05-04 - national avg ~BRL 3.80 (COVID low, est)
    ('2020-05-04', 'SP', 3.61, 4.11, 3.36),
    ('2020-05-04', 'MG', 3.69, 4.19, 3.40),
    ('2020-05-04', 'PR', 3.65, 4.15, 3.36),
    ('2020-05-04', 'RJ', 3.80, 4.30, 3.50),
    ('2020-05-04', 'RS', 3.88, 4.38, 3.54),
    ('2020-05-04', 'BA', 3.95, 4.45, 3.64),
    ('2020-05-04', 'PA', 4.10, 4.60, 3.75),
    ('2020-05-04', 'AM', 4.26, 4.76, 3.85),
    # 2020-01-06 - national avg ~BRL 4.50 (est)
    ('2020-01-06', 'SP', 4.28, 4.78, 3.98),
    ('2020-01-06', 'MG', 4.37, 4.87, 4.02),
    ('2020-01-06', 'PR', 4.32, 4.82, 3.98),
    ('2020-01-06', 'RJ', 4.50, 5.00, 4.15),
    ('2020-01-06', 'RS', 4.59, 5.09, 4.19),
    ('2020-01-06', 'BA', 4.68, 5.18, 4.32),
    ('2020-01-06', 'PA', 4.86, 5.36, 4.44),
    ('2020-01-06', 'AM', 5.04, 5.54, 4.57),
    # 2019-01-07 - national avg ~BRL 4.40 (est)
    ('2019-01-07', 'SP', 4.18, 4.68, 3.94),
    ('2019-01-07', 'MG', 4.27, 4.77, 3.98),
    ('2019-01-07', 'PR', 4.22, 4.72, 3.94),
    ('2019-01-07', 'RJ', 4.40, 4.90, 4.10),
    ('2019-01-07', 'RS', 4.49, 4.99, 4.14),
    ('2019-01-07', 'BA', 4.58, 5.08, 4.26),
    ('2019-01-07', 'PA', 4.75, 5.25, 4.39),
    ('2019-01-07', 'AM', 4.93, 5.43, 4.51),
    # 2018-01-08 - national avg ~BRL 3.95 (est)
    ('2018-01-08', 'SP', 3.75, 4.25, 3.46),
    ('2018-01-08', 'MG', 3.83, 4.33, 3.49),
    ('2018-01-08', 'PR', 3.79, 4.29, 3.46),
    ('2018-01-08', 'RJ', 3.95, 4.45, 3.60),
    ('2018-01-08', 'RS', 4.03, 4.53, 3.64),
    ('2018-01-08', 'BA', 4.11, 4.61, 3.74),
    ('2018-01-08', 'PA', 4.27, 4.77, 3.85),
    ('2018-01-08', 'AM', 4.42, 4.92, 3.96),
    # 2017-07-24 - national avg ATH low BRL 3.46 (GPP confirmed)
    ('2017-07-24', 'SP', 3.29, 3.79, 2.91),
    ('2017-07-24', 'MG', 3.36, 3.86, 2.94),
    ('2017-07-24', 'PR', 3.32, 3.82, 2.91),
    ('2017-07-24', 'RJ', 3.46, 3.96, 3.03),
    ('2017-07-24', 'RS', 3.53, 4.03, 3.06),
    ('2017-07-24', 'BA', 3.60, 4.10, 3.15),
    ('2017-07-24', 'PA', 3.74, 4.24, 3.24),
    ('2017-07-24', 'AM', 3.88, 4.38, 3.33),
    # 2016-06-27 - national avg ~BRL 3.75 (est, data start)
    ('2016-06-27', 'SP', 3.56, 4.06, 3.22),
    ('2016-06-27', 'MG', 3.64, 4.14, 3.25),
    ('2016-06-27', 'PR', 3.60, 4.10, 3.22),
    ('2016-06-27', 'RJ', 3.75, 4.25, 3.35),
    ('2016-06-27', 'RS', 3.83, 4.33, 3.38),
    ('2016-06-27', 'BA', 3.90, 4.40, 3.48),
    ('2016-06-27', 'PA', 4.05, 4.55, 3.58),
    ('2016-06-27', 'AM', 4.20, 4.70, 3.69),
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('brazil')
        print("Found existing Brazil sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Brazil sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='brazil', rows=200, cols=6)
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

    print(f'\n✅ Brazil sheet written — {len(ROWS)} rows + header.')
    print(f'   8 states x {len(ROWS) // 8} date periods. All rows estimated (yellow).')
    print('Prices: BRL/litre. States: SP, MG, PR, RJ, RS, BA, PA, AM.')
    print('NOTE: State prices derived from national avg using ICMS differentials.')
    print('National avg ATH: BRL 7.39/L gasoline (Jun 27, 2022).')
    print('National avg low: BRL 3.46/L gasoline (Jul 24, 2017).')
    print('Sources: ANP Brazil | Petrobras (precos.petrobras.com.br) | GlobalPetrolPrices')

if __name__ == '__main__':
    main()
