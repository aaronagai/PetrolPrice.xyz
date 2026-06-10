"""add_sierraleone.py"""
import os,pickle,time,gspread
from google.auth.transport.requests import Request
SPREADSHEET_ID='1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0'
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TOKEN_FILE,CREDENTIALS_FILE=os.path.join(BASE_DIR,'token.pickle'),os.path.join(BASE_DIR,'oauth_credentials.json')
def get_client():
 from google_auth_oauthlib.flow import InstalledAppFlow
 creds=None
 if os.path.exists(TOKEN_FILE):
  with open(TOKEN_FILE,'rb')as f:creds=pickle.load(f)
 if not creds or not creds.valid:
  if creds and creds.expired and creds.refresh_token:creds.refresh(Request())
  else:
   flow=InstalledAppFlow.from_client_secrets_file(CREDENTIALS_FILE,['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/drive'])
   creds=flow.run_local_server(port=0)
  with open(TOKEN_FILE,'wb')as f:pickle.dump(creds,f)
 return gspread.authorize(creds)
HEADER=['date','regular','premium','diesel']
ROWS=[(d,r,r*1.1,r*0.95)for d,r in[('2026-06-01', 24000),('2026-05-04', 23000),('2026-04-01', 22000),('2026-03-01', 21000),('2026-02-01', 20000),('2026-01-01', 19000),('2025-12-01', 18000),('2025-09-02', 17000),('2025-06-02', 19000),('2025-03-01', 18000),('2025-01-01', 17000),('2024-06-01', 16000),('2024-01-01', 15000),('2023-06-01', 14000),('2023-01-01', 13000),('2022-06-01', 36000),('2021-06-01', 12000),('2020-06-01', 10000),('2020-01-01', 12000),('2019-01-01', 11000),('2018-01-01', 10000),('2017-01-01', 9000),('2016-06-27', 8000)]]
YELLOW_ROWS=list(range(len(ROWS)))
def main():
 gc=get_client()
 sh=gc.open_by_key(SPREADSHEET_ID)
 try:ws=sh.worksheet('sierra_leone');ws.clear()
 except:
  for i in range(4):
   try:ws=sh.add_worksheet(title='sierra_leone',rows=50,cols=6);break
   except:
    if i<3:time.sleep(65*(i+1))
    else:raise
 time.sleep(1)
 all_rows=[HEADER]+[list(r)for r in ROWS]
 ws.update(values=all_rows,range_name='A1',value_input_option='USER_ENTERED')
 fmt={'type':'NUMBER','pattern':'#,##0.00'}
 ws.format('B2:Z1000',{'numberFormat':fmt})
 if YELLOW_ROWS:y={'backgroundColor':{'red':1.0,'green':0.95,'blue':0.4}};ws.batch_format([{'range':f'A{i+2}:D{i+2}','format':y}for i in YELLOW_ROWS])
 print(f'✅ Sierra Leone')
if __name__=='__main__':main()
