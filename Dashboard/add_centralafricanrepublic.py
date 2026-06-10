"""
add_centralafricanrepublic.py
Central African Republic fuel prices in Central African CFA Franc (XAF/litre).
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
    SCOPES = ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive']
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

HEADER = ['date', 'regular', 'premium', 'diesel']

ROWS = [
    ('2026-06-01', 650.00, 715.00, 617.50),
    ('2026-05-04', 645.00, 709.50, 612.75),
    ('2026-04-01', 640.00, 704.00, 608.00),
    ('2026-03-01', 635.00, 698.50, 603.25),
    ('2026-02-01', 630.00, 693.00, 598.50),
    ('2026-01-01', 625.00, 687.50, 593.75),
    ('2025-12-01', 620.00, 682.00, 589.00),
    ('2025-09-02', 615.00, 676.50, 584.25),
    ('2025-06-02', 625.00, 687.50, 593.75),
    ('2025-03-01', 620.00, 682.00, 589.00),
    ('2025-01-01', 615.00, 676.50, 584.25),
    ('2024-06-01', 605.00, 665.50, 574.75),
    ('2024-01-01', 595.00, 654.50, 565.25),
    ('2023-06-01', 590.00, 649.00, 560.50),
    ('2023-01-01', 580.00, 638.00, 551.00),
    ('2022-06-01', 880.00, 968.00, 836.00),
    ('2021-06-01', 530.00, 583.00, 503.50),
    ('2020-06-01', 480.00, 528.00, 456.00),
    ('2020-01-01', 510.00, 561.00, 484.50),
    ('2019-01-01', 500.00, 550.00, 475.00),
    ('2018-01-01', 480.00, 528.00, 456.00),
    ('2017-01-01', 460.00, 506.00, 437.00),
    ('2016-06-27', 390.00, 429.00, 370.50),
]

YELLOW_ROWS = list(range(len(ROWS)))

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    try:
        ws = sh.worksheet('central_african_republic')
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        for attempt in range(4):
            try:
                ws = sh.add_worksheet(title='central_african_republic', rows=50, cols=6)
                break
            except gspread.exceptions.APIError as e:
                if '429' in str(e) and attempt < 3:
                    time.sleep(65 * (attempt + 1))
                else:
                    raise

    time.sleep(1)
    all_rows = [HEADER] + [list(r) for r in ROWS]
    ws.update(values=all_rows, range_name='A1', value_input_option='USER_ENTERED')
    time.sleep(1)
    ws.format('A1:E500', {'horizontalAlignment': 'LEFT'})
    ws.format('B2:Z1000', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})
    if YELLOW_ROWS:
        yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
        ws.batch_format([{'range': f'A{i+2}:D{i+2}', 'format': yellow} for i in YELLOW_ROWS])

    print(f'✅ Central African Republic | {len(ROWS)} rows | XAF 650.00/L | ATH XAF 880.00')

if __name__ == '__main__':
    main()
