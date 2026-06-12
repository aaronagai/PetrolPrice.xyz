"""
add_laos.py
Creates/overwrites the Laos sheet in the Google Sheet.
Province-level maximum retail prices per date.

Sources: mem.gov.la, GlobalPetrolPrices.com, Vientiane Times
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

# ── Data (latest first) ──────────────────────────────────────────────
# Prices: LAK/litre
HEADER = ['date', 'province', 'entry', 'regular', 'diesel']

ROWS = [
    ('2026-05-02', 'Attapeu', 37306.0, 37306.0, 44096.0),
    ('2026-05-02', 'Bolikhamxai', 37040.0, 37040.0, 43838.0),
    ('2026-05-02', 'Bokeo', 37088.0, 37088.0, 43884.0),
    ('2026-05-02', 'Houaphan', 37478.0, 37478.0, 44096.0),
    ('2026-05-02', 'Khammouan', 37022.0, 37022.0, 43820.0),
    ('2026-05-02', 'Louangnamtha', 37468.0, 37468.0, 44243.0),
    ('2026-05-02', 'Luangprabang', 37432.0, 37432.0, 44261.0),
    ('2026-05-02', 'Oudomxai', 37630.0, 37630.0, 44408.0),
    ('2026-05-02', 'Phongsaly', 37934.0, 37934.0, 44703.0),
    ('2026-05-02', 'Salavan', 37268.0, 37268.0, 44059.0),
    ('2026-05-02', 'Savannakhet', 37022.0, 37022.0, 43820.0),
    ('2026-05-02', 'Vientiane', 36993.0, 36993.0, 43792.0),
    ('2026-05-02', 'Vientiane Capital', 36993.0, 36993.0, 43792.0),
    ('2026-05-02', 'Xaisomboun', 37392.0, 37392.0, 44188.0),
    ('2026-05-02', 'Xayyabouly', 37306.0, 37306.0, 44096.0),
    ('2026-05-02', 'Xekong', 37259.0, 37259.0, 44059.0),
    ('2026-04-18', 'Attapeu', 39270.0, 39270.0, 47930.0),
    ('2026-04-18', 'Bolikhamxai', 38990.0, 38990.0, 47650.0),
    ('2026-04-18', 'Bokeo', 39040.0, 39040.0, 47700.0),
    ('2026-04-18', 'Houaphan', 39450.0, 39450.0, 18110.0),
    ('2026-04-18', 'Khammouan', 38970.0, 38970.0, 47630.0),
    ('2026-04-18', 'Louangnamtha', 39440.0, 39440.0, 48090.0),
    ('2026-04-18', 'Luangprabang', 39402.0, 39402.0, 48110.0),
    ('2026-04-18', 'Oudomxai', 39610.0, 39610.0, 48270.0),
    ('2026-04-18', 'Phongsaly', 39930.0, 39930.0, 48590.0),
    ('2026-04-18', 'Salavan', 39230.0, 39230.0, 47890.0),
    ('2026-04-18', 'Savannakhet', 38970.0, 38970.0, 47630.0),
    ('2026-04-18', 'Vientiane', 38940.0, 38940.0, 47600.0),
    ('2026-04-18', 'Vientiane Capital', 38940.0, 38940.0, 47600.0),
    ('2026-04-18', 'Xaisomboun', 39360.0, 39360.0, 48030.0),
    ('2026-04-18', 'Xayyabouly', 39270.0, 39270.0, 47930.0),
    ('2026-04-18', 'Xekong', 39220.0, 39220.0, 47890.0),
    ('2026-04-09', 'Attapeu', 41210.0, 41210.0, 51570.0),
    ('2026-04-09', 'Bolikhamxai', 40930.0, 40930.0, 51290.0),
    ('2026-04-09', 'Bokeo', 40980.0, 40980.0, 51340.0),
    ('2026-04-09', 'Houaphan', 41390.0, 41390.0, 51750.0),
    ('2026-04-09', 'Khammouan', 40910.0, 40910.0, 51270.0),
    ('2026-04-09', 'Louangnamtha', 41380.0, 41380.0, 51730.0),
    ('2026-04-09', 'Luangprabang', 41390.0, 41390.0, 51750.0),
    ('2026-04-09', 'Oudomxai', 41550.0, 41550.0, 51910.0),
    ('2026-04-09', 'Phongsaly', 41870.0, 41870.0, 52230.0),
    ('2026-04-09', 'Salavan', 41470.0, 41470.0, 51530.0),
    ('2026-04-09', 'Savannakhet', 40910.0, 40910.0, 51270.0),
    ('2026-04-09', 'Vientiane', 40880.0, 40880.0, 51240.0),
    ('2026-04-09', 'Vientiane Capital', 40880.0, 40880.0, 51240.0),
    ('2026-04-09', 'Xaisomboun', 41300.0, 41300.0, 51670.0),
    ('2026-04-09', 'Xayyabouly', 41210.0, 41210.0, 51570.0),
    ('2026-04-09', 'Xekong', 41160.0, 41160.0, 51530.0),
    ('2026-04-03', 'Attapeu', 42090.0, 42090.0, 51690.0),
    ('2026-04-03', 'Bolikhamxai', 41810.0, 41810.0, 51410.0),
    ('2026-04-03', 'Bokeo', 41860.0, 41860.0, 51460.0),
    ('2026-04-03', 'Champasak', 41820.0, 41820.0, 51420.0),
    ('2026-04-03', 'Houaphan', 42270.0, 42270.0, 51870.0),
    ('2026-04-03', 'Khammouan', 41790.0, 41790.0, 51390.0),
    ('2026-04-03', 'Luangprabang', 42270.0, 42270.0, 51870.0),
    ('2026-04-03', 'Oudomxai', 42430.0, 42430.0, 52030.0),
    ('2026-04-03', 'Salavan', 42050.0, 42050.0, 51650.0),
    ('2026-04-03', 'Savannakhet', 41790.0, 41790.0, 51390.0),
    ('2026-04-03', 'Vientiane Capital', 41760.0, 41760.0, 51360.0),
    ('2026-04-03', 'Xaisomboun', 42180.0, 42180.0, 51790.0),
    ('2026-04-03', 'Xekong', 42040.0, 42040.0, 51650.0),
    ('2026-04-03', 'Xiengkhouang', 41950.0, 41950.0, 51550.0),
    ('2026-03-26', 'Attapeu', 39380.0, 39380.0, 41790.0),
    ('2026-03-26', 'Bolikhamxai', 39100.0, 39100.0, 41510.0),
    ('2026-03-26', 'Bokeo', 39150.0, 39150.0, 41560.0),
    ('2026-03-26', 'Khammouan', 39080.0, 39080.0, 41490.0),
    ('2026-03-26', 'Louangnamtha', 39550.0, 39550.0, 41950.0),
    ('2026-03-26', 'Oudomxai', 39720.0, 39720.0, 42130.0),
    ('2026-03-26', 'Salavan', 39340.0, 39340.0, 41750.0),
    ('2026-03-26', 'Savannakhet', 39080.0, 39080.0, 41490.0),
    ('2026-03-26', 'Vientiane', 39050.0, 39050.0, 41460.0),
    ('2026-03-26', 'Vientiane Capital', 39050.0, 39050.0, 41460.0),
    ('2026-03-26', 'Xaisomboun', 39470.0, 39470.0, 41890.0),
    ('2026-03-26', 'Xayyabouly', 39380.0, 39380.0, 41790.0),
    ('2026-03-26', 'Xekong', 39330.0, 39330.0, 41750.0),
    ('2026-03-10', 'Attapeu', 32430.0, 38460.0, 33190.0),
    ('2026-03-10', 'Bolikhamxai', 32150.0, 38180.0, 32910.0),
    ('2026-03-10', 'Bokeo', 32200.0, 38230.0, 32960.0),
    ('2026-03-10', 'Champasak', 32160.0, 38190.0, 32920.0),
    ('2026-03-10', 'Houaphan', 32610.0, 38630.0, 33370.0),
    ('2026-03-10', 'Luangprabang', 32610.0, 38640.0, 33370.0),
    ('2026-03-10', 'Phongsaly', 33090.0, 39120.0, 33850.0),
    ('2026-03-10', 'Salavan', 32390.0, 38410.0, 33150.0),
    ('2026-03-10', 'Savannakhet', 32130.0, 38160.0, 32890.0),
    ('2026-03-10', 'Vientiane', 32100.0, 38130.0, 32860.0),
    ('2026-03-10', 'Vientiane Capital', 32100.0, 38130.0, 32860.0),
    ('2026-03-10', 'Xaisomboun', 32520.0, 38550.0, 33290.0),
    ('2026-03-10', 'Xayyabouly', 32430.0, 38450.0, 33190.0),
    ('2026-03-10', 'Xekong', 32380.0, 38410.0, 33150.0),
    ('2026-03-10', 'Xiengkhouang', 32290.0, 38320.0, 33050.0),
    ('2025-12-04', 'Attapeu', 24010.0, 29010.0, 19390.0),
    ('2025-12-04', 'Bokeo', 23780.0, 28780.0, 19160.0),
    ('2025-12-04', 'Bolikhamxai', 23730.0, 28730.0, 19110.0),
    ('2025-12-04', 'Champasak', 23740.0, 28740.0, 19120.0),
    ('2025-12-04', 'Houaphan', 24190.0, 29180.0, 19570.0),
    ('2025-12-04', 'Khammouan', 23710.0, 28710.0, 19090.0),
    ('2025-12-04', 'Louangnamtha', 24180.0, 29170.0, 19550.0),
    ('2025-12-04', 'Luangprabang', 24190.0, 29190.0, 19570.0),
    ('2025-12-04', 'Oudomxai', 24350.0, 29350.0, 19730.0),
    ('2025-12-04', 'Phongsaly', 24670.0, 29670.0, 20050.0),
    ('2025-12-04', 'Salavan', 23970.0, 28960.0, 19350.0),
    ('2025-12-04', 'Savannakhet', 23710.0, 28710.0, 19090.0),
    ('2025-12-04', 'Vientiane', 23680.0, 28680.0, 19060.0),
    ('2025-12-04', 'Vientiane Capital', 27070.0, 31570.0, 29310.0),
    ('2025-12-04', 'Xayyabouly', 24010.0, 29000.0, 19390.0),
    ('2025-12-04', 'Xekong', 23960.0, 28960.0, 19350.0),
    ('2025-12-04', 'Xiengkhouang', 23870.0, 28870.0, 19250.0),
]

YELLOW_ROWS = []  # 0-based row indices (relative to ROWS) to highlight yellow

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('laos')
        print("Found existing Laos sheet — clearing it.")
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Laos sheet...")
        ws = sh.add_worksheet(title='laos', rows=max(len(ROWS)+100, 500), cols=8)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    batch_size = 500
    for i in range(0, len(all_rows), batch_size):
        batch = all_rows[i:i+batch_size]
        ws.update(batch, f'A{i+1}', value_input_option='USER_ENTERED')
        time.sleep(1)

    ws.format('A1:Z500', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format('C2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:Z{i+2}', yellow)
        time.sleep(0.3)

    print(f'\n✅ Laos sheet written — {len(ROWS)} rows + header.')
    print('Prices: LAK/litre')
    print('Sources: mem.gov.la, GlobalPetrolPrices.com, Vientiane Times')

if __name__ == '__main__':
    main()
