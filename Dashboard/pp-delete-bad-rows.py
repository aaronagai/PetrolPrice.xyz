#!/usr/bin/env python3
"""
pp-delete-bad-rows.py - Delete corrupt rows for a specific date from all market sheets.
Usage: python3 pp-delete-bad-rows.py [date]
  date: YYYY-MM-DD to delete (default: 2026-06-08)
"""

import os
import pickle
import time
import sys
from google.auth.transport.requests import Request
import gspread

SPREADSHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0'
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TOKEN_FILE = os.path.join(BASE_DIR, 'token.pickle')

SKIP_SHEETS = {'Overview', 'Notes', 'Sheet1', 'Template'}


def get_sheets_client():
    creds = None
    if os.path.exists(TOKEN_FILE):
        with open(TOKEN_FILE, 'rb') as f:
            creds = pickle.load(f)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            print('❌ No valid credentials found. Run pp-refresh.py locally first to auth.')
            sys.exit(1)
    return gspread.authorize(creds)


def delete_date_from_sheet(ws, target_date: str) -> int:
    """Delete all rows matching target_date in col A. Returns count deleted."""
    try:
        data = ws.get_all_values()
    except Exception as e:
        print(f'    ⚠️  Could not read: {e}')
        return 0

    # Collect row indices (1-based) to delete, in reverse order so indices stay valid
    rows_to_delete = [
        i + 1  # gspread rows are 1-based
        for i, row in enumerate(data)
        if row and row[0].strip() == target_date
    ]

    if not rows_to_delete:
        return 0

    # Delete from bottom to top so row numbers don't shift
    for row_idx in reversed(rows_to_delete):
        ws.delete_rows(row_idx)
        time.sleep(0.3)  # avoid rate limits

    return len(rows_to_delete)


def main():
    target_date = sys.argv[1] if len(sys.argv) > 1 else '2026-06-08'

    print(f'\n{"="*60}')
    print(f'DELETE ROWS: {target_date}')
    print('='*60)

    gc = get_sheets_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    worksheets = sh.worksheets()
    market_sheets = [ws for ws in worksheets if ws.title not in SKIP_SHEETS]

    print(f'Scanning {len(market_sheets)} market sheets...\n')

    deleted_total = 0
    affected = []

    for i, ws in enumerate(market_sheets, 1):
        print(f'[{i:3d}/{len(market_sheets)}] {ws.title:30s}...', end=' ', flush=True)
        count = delete_date_from_sheet(ws, target_date)
        if count:
            print(f'🗑️  deleted {count} row(s)')
            affected.append(ws.title)
            deleted_total += count
        else:
            print('✓ clean')
        time.sleep(0.1)

    print(f'\n{"="*60}')
    print(f'DONE: deleted {deleted_total} row(s) across {len(affected)} sheets')
    if affected:
        print(f'Affected: {", ".join(affected)}')
    print('='*60)


if __name__ == '__main__':
    main()
