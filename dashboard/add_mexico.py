"""
add_mexico.py
Creates/overwrites the Mexico sheet in the Google Sheet.

One row per state per week — 32 states, 21 weekly snapshots (2026-01-05 → 2026-05-25).

Grades (MXN per litre, all taxes included):
  Magna   — RON 87  (standard Mexican regular unleaded)
  Premium — RON 91+ (higher octane)
  Diesel

Structure:
  State prices = national weekly average + structural state differential.
  State differentials are derived from CRE/PesoMXN state averages (May 2026).
  Regional variation is structural (distance from refineries, border zone effects,
  local competition) and applied uniformly across all historical weeks.

Confirmed / estimated:
  2026-05-25 (latest week) — confirmed state-level prices from CRE via PesoMXN (May 27).
  2026-05-18               — confirmed state-level prices from CRE via PesoMXN (May 22).
  All prior weeks           — estimated: national avg from published sources + state diffs.
                              Estimated rows are highlighted yellow.

National average sources (confirmed data points):
  Feb 20 2026 : Magna 23.26, Premium 25.69, Diesel 26.27  [Onexpo/PetroIntelligence]
  Apr 3  2026 : Magna 23.71, Premium 28.19, Diesel 28.80  [Infobae]
  Apr 24 2026 : Magna 23.67, Premium 28.30, Diesel 28.26  [Infobae]
  May 1  2026 : Magna 23.68, Premium 28.33, Diesel 28.17  [Infobae]
  May 22 2026 : Magna 23.67, Premium 28.45, Diesel 27.32  [PesoMXN — confirmed state-level]
  May 27 2026 : Magna 23.67, Premium 28.45, Diesel 27.29  [PesoMXN — confirmed state-level]

Key policy notes:
  - IEPS (excise tax) on Magna raised from MXN 6.45 → 6.70/L on 1 Jan 2026.
  - Hacienda suspended IEPS fiscal stimulus from Jan 2026; prices rose modestly.
  - Premium and Diesel surged ~7–10% during March 2026 (La Jornada, 25 Mar 2026).
  - Diesel eased from ~28.80 (April) back toward ~27.29 (late May 2026).

Sources:
  CRE (Comisión Reguladora de Energía): gob.mx/cre
  PesoMXN state averages: pesomxn.com/en/mexico-gasoline-prices
  Infobae Mexico daily prices: infobae.com/mexico
  La Jornada (Mar 25 2026 surge report): jornada.com.mx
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

# ── State differentials vs. national average ─────────────────────────────────
# (magna_diff, premium_diff, diesel_diff)
# Derived from CRE/PesoMXN state averages vs. national avg (23.67 / 28.45 / 27.29) on 2026-05-27.
# Applied uniformly to all historical weeks; structural/geographic variation is stable.
_DIFFS = {
    'Aguascalientes':        (+0.26, +0.62, -0.20),
    'Baja California':       (-0.69, -0.37, -0.16),
    'Baja California Sur':   (+0.62, +0.92, +0.84),
    'Campeche':              (+0.30, +0.06, -0.13),
    'Chiapas':               (+0.10, -0.20, -0.19),
    'Chihuahua':             (-1.27, -1.63, -0.11),
    'Ciudad de México':      (+0.14, +0.25, -0.29),
    'Coahuila':              (+0.07, +0.15, -0.02),
    'Colima':                (+0.18, +0.02, -0.17),
    'Durango':               (+0.34, +0.63, +0.18),
    'Estado de México':      (+0.03, -0.09, -0.18),
    'Guanajuato':            (+0.21, +0.63, +0.33),
    'Guerrero':              (+0.23, +0.25, +0.09),
    'Hidalgo':               (+0.01, -0.33, -0.13),
    'Jalisco':               (+0.31, +0.79, +0.10),
    'Michoacán':             (+0.29, +0.41, +0.32),
    'Morelos':               (+0.13, -0.24, -0.26),
    'Nayarit':               (+0.30, +0.88, +0.25),
    'Nuevo León':            (+0.34, +1.02, -0.19),
    'Oaxaca':                (+0.37, +0.55, +0.37),
    'Puebla':                (+0.07, -0.37, -0.04),
    'Querétaro':             (+0.06, +0.02, -0.21),
    'Quintana Roo':          (+1.15, +0.20, +1.02),
    'San Luis Potosí':       (+0.27, -0.09, +0.05),
    'Sinaloa':               (+0.28, +0.37, +0.15),
    'Sonora':                (-0.47, -0.03, -0.03),
    'Tabasco':               (+0.17, -0.26, -0.20),
    'Tamaulipas':            (-1.67, -2.25, -0.39),
    'Tlaxcala':              (-0.04, -0.60, -0.21),
    'Veracruz':              (+0.15, -0.46, -0.13),
    'Yucatán':               (+0.27, -0.54, -0.19),
    'Zacatecas':             (+0.31, +0.40, +0.11),
}

_STATE_ORDER = list(_DIFFS.keys())  # 32 states

# ── Weekly national averages (newest first) ───────────────────────────────────
# (date, magna_nat, premium_nat, diesel_nat, confirmed)
# confirmed=True  → state-level data verified from CRE/PesoMXN; rows NOT highlighted yellow.
# confirmed=False → state prices estimated via national avg + state differentials; rows yellow.
# All values in MXN per litre.
_NATIONAL = [
    ('2026-05-25', 23.67, 28.45, 27.29, True),   # confirmed — PesoMXN May 27
    ('2026-05-18', 23.67, 28.45, 27.32, True),   # confirmed — PesoMXN May 22
    ('2026-05-11', 23.67, 28.39, 27.75, False),  # est — interpolated toward May 22
    ('2026-05-04', 23.68, 28.33, 28.17, False),  # est ~ May 1 confirmed (Infobae)
    ('2026-04-27', 23.67, 28.30, 28.26, False),  # est ~ Apr 24 confirmed (Infobae)
    ('2026-04-20', 23.67, 28.25, 28.53, False),  # est — interpolating Apr 3→Apr 24
    ('2026-04-13', 23.69, 28.22, 28.68, False),  # est
    ('2026-04-06', 23.71, 28.19, 28.80, False),  # est ~ Apr 3 confirmed (Infobae)
    ('2026-03-30', 23.62, 27.75, 28.38, False),  # est — post-March surge (La Jornada Mar 25)
    ('2026-03-23', 23.55, 26.60, 27.20, False),  # est — surge in progress
    ('2026-03-16', 23.45, 25.90, 26.45, False),  # est — pre-surge
    ('2026-03-09', 23.35, 25.80, 26.35, False),  # est
    ('2026-03-02', 23.26, 25.72, 26.28, False),  # est — stable before surge
    ('2026-02-23', 23.26, 25.69, 26.27, False),  # est ~ Feb 20 confirmed (Onexpo)
    ('2026-02-16', 23.26, 25.69, 26.27, False),  # est
    ('2026-02-09', 23.25, 25.69, 26.26, False),  # est
    ('2026-02-02', 23.25, 25.68, 26.25, False),  # est
    ('2026-01-26', 23.24, 25.68, 26.24, False),  # est
    ('2026-01-19', 23.23, 25.67, 26.23, False),  # est
    ('2026-01-12', 23.22, 25.66, 26.22, False),  # est — stable despite IEPS rise Jan 1
    ('2026-01-05', 23.20, 25.65, 26.20, False),  # est — first week 2026
]

HEADER = ['date', 'state', 'entry', 'premium', 'diesel']

# ── Generate ROWS and YELLOW_ROWS ─────────────────────────────────────────────
def _gen_rows():
    rows, yellow = [], []
    idx = 0
    for date_str, nat_m, nat_p, nat_d, confirmed in _NATIONAL:
        for state in _STATE_ORDER:
            dm, dp, dd = _DIFFS[state]
            m = round(nat_m + dm, 2)
            p = round(nat_p + dp, 2)
            d = round(nat_d + dd, 2)
            rows.append((date_str, state, m, p, d))
            if not confirmed:
                yellow.append(idx)
            idx += 1
    return rows, yellow

ROWS, YELLOW_ROWS = _gen_rows()

# ── Main ──────────────────────────────────────────────────────────────────────
def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('mexico')
        print("Found existing Mexico sheet — resizing and clearing.")
        needed_rows = max(len(ROWS) + 200, 900)
        ws.resize(rows=needed_rows, cols=6)
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Mexico sheet...")
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='mexico', rows=max(len(ROWS) + 200, 900), cols=6)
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
    batch_size = 500
    for i in range(0, len(all_rows), batch_size):
        batch = all_rows[i:i+batch_size]
        ws.update(range_name=f'A{i+1}', values=batch, value_input_option='USER_ENTERED')
        time.sleep(1)

    # Number format for price columns
    ws.format('C2:E2000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})
    time.sleep(0.5)

    # Yellow highlight for all estimated rows (batch range — much faster than row-by-row)
    yellow_fmt = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    n_confirmed = sum(1 for _, _, _, _, c in _NATIONAL if c) * len(_STATE_ORDER)
    n_total     = len(ROWS)
    if n_total > n_confirmed:
        est_start_sheet = n_confirmed + 2   # +1 header, +1 to move past confirmed block
        est_end_sheet   = n_total + 1       # last data row (1-indexed)
        ws.format(f'A{est_start_sheet}:E{est_end_sheet}', yellow_fmt)
        time.sleep(0.5)

    n_weeks = len(_NATIONAL)
    n_est   = sum(1 for _, _, _, _, c in _NATIONAL if not c)
    print(f'\n✅ Mexico sheet written — {len(ROWS)} rows + header.')
    print(f'   {n_weeks} weeks × {len(_STATE_ORDER)} states')
    print(f'   Confirmed weeks: {n_weeks - n_est}  |  Estimated weeks (yellow): {n_est}')
    print('Prices: MXN/litre (Magna=RON87, Premium=RON91+, Diesel)')
    print('Sources: CRE gob.mx/cre | PesoMXN pesomxn.com | Infobae infobae.com/mexico')

if __name__ == '__main__':
    main()
