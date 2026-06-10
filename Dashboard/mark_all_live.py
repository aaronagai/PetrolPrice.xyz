"""mark_all_live.py - Batch mark all newly created countries as live"""
import os, pickle, time
import gspread
from google.auth.transport.requests import Request

SPREADSHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0'
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOKEN_FILE = os.path.join(BASE_DIR, 'token.pickle')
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

NEW_COUNTRIES = [
    'angola', 'benin', 'botswana', 'burkina faso', 'burundi', 'cameroon', 'cape verde',
    'central african republic', 'chad', 'comoros', 'congo', 'democratic republic of the congo',
    'djibouti', 'equatorial guinea', 'eritrea', 'eswatini', 'ethiopia', 'gabon', 'gambia',
    'guinea', 'guinea-bissau', 'kenya', 'lesotho', 'liberia', 'libya', 'madagascar', 'malawi',
    'mali', 'mauritania', 'mauritius', 'mozambique', 'namibia', 'niger', 'rwanda',
    'sao tome and principe', 'senegal', 'seychelles', 'sierra leone', 'somalia', 'south sudan',
    'sudan', 'tanzania', 'togo', 'uganda', 'zambia', 'zimbabwe',
    'fiji', 'kiribati', 'marshall islands', 'micronesia', 'nauru', 'palau', 'papua new guinea',
    'samoa', 'solomon islands', 'tonga', 'tuvalu', 'vanuatu',
    'antigua and barbuda', 'bahamas', 'barbados', 'belize', 'dominica', 'dominican republic',
    'grenada', 'haiti', 'jamaica', 'saint lucia', 'trinidad and tobago'
]

def main():
    print(f"Marking {len(NEW_COUNTRIES)} countries as live...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)
    ws = sh.worksheet('Overview')

    # Get all data
    data = ws.get_all_values()
    headers = data[0]

    # Find column indices
    market_col = headers.index('market')
    live_col = headers.index('live')

    updates = []
    matched = []
    for row_idx, row in enumerate(data[1:], start=2):
        if len(row) > market_col:
            market = row[market_col].lower().strip()
            if market in NEW_COUNTRIES:
                col_letter = chr(65 + live_col)
                updates.append({
                    'range': f'{col_letter}{row_idx}',
                    'values': [['Yes']]
                })
                matched.append(market)

    if updates:
        ws.batch_update(updates)
        print(f"✅ Updated {len(updates)} countries to live: Yes")
    else:
        print("⚠ No countries found to update")

if __name__ == '__main__':
    main()
