"""
add_canada.py
Creates/overwrites the Canada sheet in the Google Sheet.

One row per province/territory per week (NRCan weekly, Tuesday publication, Monday date).

Grades (CAD per litre, all taxes included):
  Regular   — RON 87  (standard Canadian regular unleaded, from NRCan weekly city data)
  Premium   — Regular + $0.11/L [est]
  Diesel    — Regular + $0.21/L [est]

Provinces/Territories (13 total):
  BC, AB, SK, MB, ON, QC, NB, NS, PEI, NL, YT, NT, NU

City → Province mapping (NRCan confirmed):
  Vancouver → BC   Calgary → AB    Regina → SK     Winnipeg → MB
  Toronto → ON     Montreal → QC   Halifax → NS    St. John's → NL
  Whitehorse → YT  Yellowknife → NT

Estimated (no NRCan city):
  NB  = Halifax + $0.05
  PEI = Halifax + $0.08
  NU  = Yellowknife + $0.55 (remote supply premium)

Sources:
  NRCan weekly transportation fuel prices:
    natural-resources.canada.ca/domestic-international-markets/transportation-fuel-prices

Notes:
  - NRCan publishes weekly on Mondays; week-ending dates are Tuesdays; rows use Monday dates.
  - Federal fuel excise tax suspension: 10¢/L gas, 4¢/L diesel, Apr 23–Sep 7 2026.
    NRCan prices include this reduction where in effect (from Apr 27 row onwards).
  - [est] rows are highlighted yellow in the sheet.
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
# Regular: confirmed NRCan city price (CAD/litre)
# Premium: Regular + $0.11 [est]
# Diesel:  Regular + $0.21 [est]
# Yellow rows = estimated provinces (NB, PEI, NU)
HEADER = ['date', 'province', 'entry', 'premium', 'diesel']

ROWS = [
    # ── 2026-05-25 ───────────────────────────────────────────────────────────
    ('2026-05-25', 'British Columbia'              , 2.25, 2.36, 2.46),  # [NRCan Vancouver]
    ('2026-05-25', 'Alberta'                       , 1.80, 1.91, 2.01),  # [NRCan Calgary]
    ('2026-05-25', 'Saskatchewan'                  , 1.83, 1.94, 2.04),  # [NRCan Regina]
    ('2026-05-25', 'Manitoba'                      , 1.77, 1.88, 1.98),  # [NRCan Winnipeg]
    ('2026-05-25', 'Ontario'                       , 1.93, 2.04, 2.14),  # [NRCan Toronto]
    ('2026-05-25', 'Quebec'                        , 2.02, 2.13, 2.23),  # [NRCan Montreal]
    ('2026-05-25', 'New Brunswick'                 , 2.01, 2.12, 2.22),  # [est: Halifax+0.05]
    ('2026-05-25', 'Nova Scotia'                   , 1.96, 2.07, 2.17),  # [NRCan Halifax]
    ('2026-05-25', 'Prince Edward Island'          , 2.04, 2.15, 2.25),  # [est: Halifax+0.08]
    ('2026-05-25', 'Newfoundland & Labrador'       , 2.11, 2.22, 2.32),  # [NRCan St. Johns]
    ('2026-05-25', 'Yukon'                         , 2.10, 2.21, 2.31),  # [NRCan Whitehorse]
    ('2026-05-25', 'Northwest Territories'         , 1.99, 2.10, 2.20),  # [NRCan Yellowknife]
    ('2026-05-25', 'Nunavut'                       , 2.54, 2.65, 2.75),  # [est: Yellowknife+0.55]

    # ── 2026-05-18 ───────────────────────────────────────────────────────────
    ('2026-05-18', 'British Columbia'              , 2.23, 2.34, 2.44),  # [NRCan Vancouver]
    ('2026-05-18', 'Alberta'                       , 1.87, 1.98, 2.08),  # [NRCan Calgary]
    ('2026-05-18', 'Saskatchewan'                  , 1.85, 1.96, 2.06),  # [NRCan Regina]
    ('2026-05-18', 'Manitoba'                      , 1.83, 1.94, 2.04),  # [NRCan Winnipeg]
    ('2026-05-18', 'Ontario'                       , 1.91, 2.02, 2.12),  # [NRCan Toronto]
    ('2026-05-18', 'Quebec'                        , 2.01, 2.12, 2.22),  # [NRCan Montreal]
    ('2026-05-18', 'New Brunswick'                 , 2.00, 2.11, 2.21),  # [est: Halifax+0.05]
    ('2026-05-18', 'Nova Scotia'                   , 1.95, 2.06, 2.16),  # [NRCan Halifax]
    ('2026-05-18', 'Prince Edward Island'          , 2.02, 2.13, 2.23),  # [est: Halifax+0.08]
    ('2026-05-18', 'Newfoundland & Labrador'       , 2.11, 2.22, 2.32),  # [NRCan St. Johns]
    ('2026-05-18', 'Yukon'                         , 2.10, 2.21, 2.31),  # [NRCan Whitehorse]
    ('2026-05-18', 'Northwest Territories'         , 2.00, 2.11, 2.21),  # [NRCan Yellowknife]
    ('2026-05-18', 'Nunavut'                       , 2.55, 2.66, 2.76),  # [est: Yellowknife+0.55]

    # ── 2026-05-11 ───────────────────────────────────────────────────────────
    ('2026-05-11', 'British Columbia'              , 2.22, 2.33, 2.43),  # [NRCan Vancouver]
    ('2026-05-11', 'Alberta'                       , 1.74, 1.85, 1.95),  # [NRCan Calgary]
    ('2026-05-11', 'Saskatchewan'                  , 1.87, 1.98, 2.08),  # [NRCan Regina]
    ('2026-05-11', 'Manitoba'                      , 1.81, 1.92, 2.02),  # [NRCan Winnipeg]
    ('2026-05-11', 'Ontario'                       , 1.89, 2.00, 2.10),  # [NRCan Toronto]
    ('2026-05-11', 'Quebec'                        , 1.99, 2.10, 2.20),  # [NRCan Montreal]
    ('2026-05-11', 'New Brunswick'                 , 1.97, 2.08, 2.18),  # [est: Halifax+0.05]
    ('2026-05-11', 'Nova Scotia'                   , 1.92, 2.03, 2.13),  # [NRCan Halifax]
    ('2026-05-11', 'Prince Edward Island'          , 2.00, 2.11, 2.21),  # [est: Halifax+0.08]
    ('2026-05-11', 'Newfoundland & Labrador'       , 2.06, 2.17, 2.27),  # [NRCan St. Johns]
    ('2026-05-11', 'Yukon'                         , 2.08, 2.19, 2.29),  # [NRCan Whitehorse]
    ('2026-05-11', 'Northwest Territories'         , 2.00, 2.11, 2.21),  # [NRCan Yellowknife]
    ('2026-05-11', 'Nunavut'                       , 2.55, 2.66, 2.76),  # [est: Yellowknife+0.55]

    # ── 2026-05-04 ───────────────────────────────────────────────────────────
    ('2026-05-04', 'British Columbia'              , 2.21, 2.32, 2.42),  # [NRCan Vancouver]
    ('2026-05-04', 'Alberta'                       , 1.78, 1.89, 1.99),  # [NRCan Calgary]
    ('2026-05-04', 'Saskatchewan'                  , 1.85, 1.96, 2.06),  # [NRCan Regina]
    ('2026-05-04', 'Manitoba'                      , 1.83, 1.94, 2.04),  # [NRCan Winnipeg]
    ('2026-05-04', 'Ontario'                       , 1.85, 1.96, 2.06),  # [NRCan Toronto]
    ('2026-05-04', 'Quebec'                        , 1.97, 2.08, 2.18),  # [NRCan Montreal]
    ('2026-05-04', 'New Brunswick'                 , 1.94, 2.05, 2.15),  # [est: Halifax+0.05]
    ('2026-05-04', 'Nova Scotia'                   , 1.89, 2.00, 2.10),  # [NRCan Halifax]
    ('2026-05-04', 'Prince Edward Island'          , 1.97, 2.08, 2.18),  # [est: Halifax+0.08]
    ('2026-05-04', 'Newfoundland & Labrador'       , 2.01, 2.12, 2.22),  # [NRCan St. Johns]
    ('2026-05-04', 'Yukon'                         , 1.93, 2.04, 2.14),  # [NRCan Whitehorse]
    ('2026-05-04', 'Northwest Territories'         , 1.81, 1.92, 2.02),  # [NRCan Yellowknife]
    ('2026-05-04', 'Nunavut'                       , 2.36, 2.47, 2.57),  # [est: Yellowknife+0.55]

    # ── 2026-04-27 ───────────────────────────────────────────────────────────
    ('2026-04-27', 'British Columbia'              , 2.12, 2.23, 2.33),  # [NRCan Vancouver]
    ('2026-04-27', 'Alberta'                       , 1.59, 1.70, 1.80),  # [NRCan Calgary]
    ('2026-04-27', 'Saskatchewan'                  , 1.66, 1.77, 1.87),  # [NRCan Regina]
    ('2026-04-27', 'Manitoba'                      , 1.65, 1.76, 1.86),  # [NRCan Winnipeg]
    ('2026-04-27', 'Ontario'                       , 1.73, 1.84, 1.94),  # [NRCan Toronto]
    ('2026-04-27', 'Quebec'                        , 1.85, 1.96, 2.06),  # [NRCan Montreal]
    ('2026-04-27', 'New Brunswick'                 , 1.81, 1.92, 2.02),  # [est: Halifax+0.05]
    ('2026-04-27', 'Nova Scotia'                   , 1.76, 1.87, 1.97),  # [NRCan Halifax]
    ('2026-04-27', 'Prince Edward Island'          , 1.84, 1.95, 2.05),  # [est: Halifax+0.08]
    ('2026-04-27', 'Newfoundland & Labrador'       , 1.88, 1.99, 2.09),  # [NRCan St. Johns]
    ('2026-04-27', 'Yukon'                         , 1.88, 1.99, 2.09),  # [NRCan Whitehorse]
    ('2026-04-27', 'Northwest Territories'         , 1.72, 1.83, 1.93),  # [NRCan Yellowknife]
    ('2026-04-27', 'Nunavut'                       , 2.27, 2.38, 2.48),  # [est: Yellowknife+0.55]

    # ── 2026-04-20 ───────────────────────────────────────────────────────────
    ('2026-04-20', 'British Columbia'              , 2.08, 2.19, 2.29),  # [NRCan Vancouver]
    ('2026-04-20', 'Alberta'                       , 1.65, 1.76, 1.86),  # [NRCan Calgary]
    ('2026-04-20', 'Saskatchewan'                  , 1.66, 1.77, 1.87),  # [NRCan Regina]
    ('2026-04-20', 'Manitoba'                      , 1.68, 1.79, 1.89),  # [NRCan Winnipeg]
    ('2026-04-20', 'Ontario'                       , 1.70, 1.81, 1.91),  # [NRCan Toronto]
    ('2026-04-20', 'Quebec'                        , 1.84, 1.95, 2.05),  # [NRCan Montreal]
    ('2026-04-20', 'New Brunswick'                 , 1.79, 1.90, 2.00),  # [est: Halifax+0.05]
    ('2026-04-20', 'Nova Scotia'                   , 1.74, 1.85, 1.95),  # [NRCan Halifax]
    ('2026-04-20', 'Prince Edward Island'          , 1.82, 1.93, 2.03),  # [est: Halifax+0.08]
    ('2026-04-20', 'Newfoundland & Labrador'       , 1.87, 1.98, 2.08),  # [NRCan St. Johns]
    ('2026-04-20', 'Yukon'                         , 1.96, 2.07, 2.17),  # [NRCan Whitehorse]
    ('2026-04-20', 'Northwest Territories'         , 1.80, 1.91, 2.01),  # [NRCan Yellowknife]
    ('2026-04-20', 'Nunavut'                       , 2.35, 2.46, 2.56),  # [est: Yellowknife+0.55]

    # ── 2026-04-13 ───────────────────────────────────────────────────────────
    ('2026-04-13', 'British Columbia'              , 2.14, 2.25, 2.35),  # [NRCan Vancouver]
    ('2026-04-13', 'Alberta'                       , 1.62, 1.73, 1.83),  # [NRCan Calgary]
    ('2026-04-13', 'Saskatchewan'                  , 1.74, 1.85, 1.95),  # [NRCan Regina]
    ('2026-04-13', 'Manitoba'                      , 1.77, 1.88, 1.98),  # [NRCan Winnipeg]
    ('2026-04-13', 'Ontario'                       , 1.79, 1.90, 2.00),  # [NRCan Toronto]
    ('2026-04-13', 'Quebec'                        , 1.94, 2.05, 2.15),  # [NRCan Montreal]
    ('2026-04-13', 'New Brunswick'                 , 1.88, 1.99, 2.09),  # [est: Halifax+0.05]
    ('2026-04-13', 'Nova Scotia'                   , 1.83, 1.94, 2.04),  # [NRCan Halifax]
    ('2026-04-13', 'Prince Edward Island'          , 1.91, 2.02, 2.12),  # [est: Halifax+0.08]
    ('2026-04-13', 'Newfoundland & Labrador'       , 1.97, 2.08, 2.18),  # [NRCan St. Johns]
    ('2026-04-13', 'Yukon'                         , 1.98, 2.09, 2.19),  # [NRCan Whitehorse]
    ('2026-04-13', 'Northwest Territories'         , 1.85, 1.96, 2.06),  # [NRCan Yellowknife]
    ('2026-04-13', 'Nunavut'                       , 2.40, 2.51, 2.61),  # [est: Yellowknife+0.55]

    # ── 2026-04-06 ───────────────────────────────────────────────────────────
    ('2026-04-06', 'British Columbia'              , 2.17, 2.28, 2.38),  # [NRCan Vancouver]
    ('2026-04-06', 'Alberta'                       , 1.69, 1.80, 1.90),  # [NRCan Calgary]
    ('2026-04-06', 'Saskatchewan'                  , 1.75, 1.86, 1.96),  # [NRCan Regina]
    ('2026-04-06', 'Manitoba'                      , 1.74, 1.85, 1.95),  # [NRCan Winnipeg]
    ('2026-04-06', 'Ontario'                       , 1.85, 1.96, 2.06),  # [NRCan Toronto]
    ('2026-04-06', 'Quebec'                        , 1.99, 2.10, 2.20),  # [NRCan Montreal]
    ('2026-04-06', 'New Brunswick'                 , 1.90, 2.01, 2.11),  # [est: Halifax+0.05]
    ('2026-04-06', 'Nova Scotia'                   , 1.85, 1.96, 2.06),  # [NRCan Halifax]
    ('2026-04-06', 'Prince Edward Island'          , 1.93, 2.04, 2.14),  # [est: Halifax+0.08]
    ('2026-04-06', 'Newfoundland & Labrador'       , 2.04, 2.15, 2.25),  # [NRCan St. Johns]
    ('2026-04-06', 'Yukon'                         , 1.98, 2.09, 2.19),  # [NRCan Whitehorse]
    ('2026-04-06', 'Northwest Territories'         , 1.79, 1.90, 2.00),  # [NRCan Yellowknife]
    ('2026-04-06', 'Nunavut'                       , 2.35, 2.46, 2.56),  # [est: Yellowknife+0.55]

    # ── 2026-03-30 ───────────────────────────────────────────────────────────
    ('2026-03-30', 'British Columbia'              , 2.11, 2.22, 2.32),  # [NRCan Vancouver]
    ('2026-03-30', 'Alberta'                       , 1.69, 1.80, 1.90),  # [NRCan Calgary]
    ('2026-03-30', 'Saskatchewan'                  , 1.66, 1.77, 1.87),  # [NRCan Regina]
    ('2026-03-30', 'Manitoba'                      , 1.70, 1.81, 1.91),  # [NRCan Winnipeg]
    ('2026-03-30', 'Ontario'                       , 1.72, 1.83, 1.93),  # [NRCan Toronto]
    ('2026-03-30', 'Quebec'                        , 1.88, 1.99, 2.09),  # [NRCan Montreal]
    ('2026-03-30', 'New Brunswick'                 , 1.82, 1.93, 2.03),  # [est: Halifax+0.05]
    ('2026-03-30', 'Nova Scotia'                   , 1.77, 1.88, 1.98),  # [NRCan Halifax]
    ('2026-03-30', 'Prince Edward Island'          , 1.85, 1.96, 2.06),  # [est: Halifax+0.08]
    ('2026-03-30', 'Newfoundland & Labrador'       , 1.89, 2.00, 2.10),  # [NRCan St. Johns]
    ('2026-03-30', 'Yukon'                         , 1.98, 2.09, 2.19),  # [NRCan Whitehorse]
    ('2026-03-30', 'Northwest Territories'         , 1.74, 1.85, 1.95),  # [NRCan Yellowknife]
    ('2026-03-30', 'Nunavut'                       , 2.29, 2.40, 2.50),  # [est: Yellowknife+0.55]

    # ── 2026-03-23 ───────────────────────────────────────────────────────────
    ('2026-03-23', 'British Columbia'              , 2.14, 2.25, 2.35),  # [NRCan Vancouver]
    ('2026-03-23', 'Alberta'                       , 1.65, 1.76, 1.86),  # [NRCan Calgary]
    ('2026-03-23', 'Saskatchewan'                  , 1.66, 1.77, 1.87),  # [NRCan Regina]
    ('2026-03-23', 'Manitoba'                      , 1.68, 1.79, 1.89),  # [NRCan Winnipeg]
    ('2026-03-23', 'Ontario'                       , 1.73, 1.84, 1.94),  # [NRCan Toronto]
    ('2026-03-23', 'Quebec'                        , 1.89, 2.00, 2.10),  # [NRCan Montreal]
    ('2026-03-23', 'New Brunswick'                 , 1.77, 1.88, 1.98),  # [est: Halifax+0.05]
    ('2026-03-23', 'Nova Scotia'                   , 1.72, 1.83, 1.93),  # [NRCan Halifax]
    ('2026-03-23', 'Prince Edward Island'          , 1.80, 1.91, 2.01),  # [est: Halifax+0.08]
    ('2026-03-23', 'Newfoundland & Labrador'       , 1.83, 1.94, 2.04),  # [NRCan St. Johns]
    ('2026-03-23', 'Yukon'                         , 1.94, 2.05, 2.15),  # [NRCan Whitehorse]
    ('2026-03-23', 'Northwest Territories'         , 1.61, 1.72, 1.82),  # [NRCan Yellowknife]
    ('2026-03-23', 'Nunavut'                       , 2.16, 2.27, 2.37),  # [est: Yellowknife+0.55]

    # ── 2026-03-16 ───────────────────────────────────────────────────────────
    ('2026-03-16', 'British Columbia'              , 1.96, 2.07, 2.17),  # [NRCan Vancouver]
    ('2026-03-16', 'Alberta'                       , 1.52, 1.63, 1.73),  # [NRCan Calgary]
    ('2026-03-16', 'Saskatchewan'                  , 1.56, 1.67, 1.77),  # [NRCan Regina]
    ('2026-03-16', 'Manitoba'                      , 1.53, 1.64, 1.74),  # [NRCan Winnipeg]
    ('2026-03-16', 'Ontario'                       , 1.62, 1.73, 1.83),  # [NRCan Toronto]
    ('2026-03-16', 'Quebec'                        , 1.80, 1.91, 2.01),  # [NRCan Montreal]
    ('2026-03-16', 'New Brunswick'                 , 1.70, 1.81, 1.91),  # [est: Halifax+0.05]
    ('2026-03-16', 'Nova Scotia'                   , 1.65, 1.76, 1.86),  # [NRCan Halifax]
    ('2026-03-16', 'Prince Edward Island'          , 1.73, 1.84, 1.94),  # [est: Halifax+0.08]
    ('2026-03-16', 'Newfoundland & Labrador'       , 1.72, 1.83, 1.93),  # [NRCan St. Johns]
    ('2026-03-16', 'Yukon'                         , 1.76, 1.87, 1.97),  # [NRCan Whitehorse]
    ('2026-03-16', 'Northwest Territories'         , 1.54, 1.65, 1.75),  # [NRCan Yellowknife]
    ('2026-03-16', 'Nunavut'                       , 2.09, 2.20, 2.30),  # [est: Yellowknife+0.55]

    # ── 2026-03-09 ───────────────────────────────────────────────────────────
    ('2026-03-09', 'British Columbia'              , 1.84, 1.95, 2.05),  # [NRCan Vancouver]
    ('2026-03-09', 'Alberta'                       , 1.46, 1.57, 1.67),  # [NRCan Calgary]
    ('2026-03-09', 'Saskatchewan'                  , 1.44, 1.55, 1.65),  # [NRCan Regina]
    ('2026-03-09', 'Manitoba'                      , 1.43, 1.54, 1.64),  # [NRCan Winnipeg]
    ('2026-03-09', 'Ontario'                       , 1.51, 1.62, 1.72),  # [NRCan Toronto]
    ('2026-03-09', 'Quebec'                        , 1.69, 1.80, 1.90),  # [NRCan Montreal]
    ('2026-03-09', 'New Brunswick'                 , 1.58, 1.69, 1.79),  # [est: Halifax+0.05]
    ('2026-03-09', 'Nova Scotia'                   , 1.53, 1.64, 1.74),  # [NRCan Halifax]
    ('2026-03-09', 'Prince Edward Island'          , 1.61, 1.72, 1.82),  # [est: Halifax+0.08]
    ('2026-03-09', 'Newfoundland & Labrador'       , 1.56, 1.67, 1.77),  # [NRCan St. Johns]
    ('2026-03-09', 'Yukon'                         , 1.63, 1.74, 1.84),  # [NRCan Whitehorse]
    ('2026-03-09', 'Northwest Territories'         , 1.46, 1.57, 1.67),  # [NRCan Yellowknife]
    ('2026-03-09', 'Nunavut'                       , 2.01, 2.12, 2.22),  # [est: Yellowknife+0.55]

    # ── 2026-03-02 ───────────────────────────────────────────────────────────
    ('2026-03-02', 'British Columbia'              , 1.73, 1.84, 1.94),  # [NRCan Vancouver]
    ('2026-03-02', 'Alberta'                       , 1.27, 1.38, 1.48),  # [NRCan Calgary]
    ('2026-03-02', 'Saskatchewan'                  , 1.32, 1.43, 1.53),  # [NRCan Regina]
    ('2026-03-02', 'Manitoba'                      , 1.29, 1.40, 1.50),  # [NRCan Winnipeg]
    ('2026-03-02', 'Ontario'                       , 1.35, 1.46, 1.56),  # [NRCan Toronto]
    ('2026-03-02', 'Quebec'                        , 1.53, 1.64, 1.74),  # [NRCan Montreal]
    ('2026-03-02', 'New Brunswick'                 , 1.43, 1.54, 1.64),  # [est: Halifax+0.05]
    ('2026-03-02', 'Nova Scotia'                   , 1.38, 1.49, 1.59),  # [NRCan Halifax]
    ('2026-03-02', 'Prince Edward Island'          , 1.46, 1.57, 1.67),  # [est: Halifax+0.08]
    ('2026-03-02', 'Newfoundland & Labrador'       , 1.46, 1.57, 1.67),  # [NRCan St. Johns]
    ('2026-03-02', 'Yukon'                         , 1.49, 1.60, 1.70),  # [NRCan Whitehorse]
    ('2026-03-02', 'Northwest Territories'         , 1.34, 1.45, 1.55),  # [NRCan Yellowknife]
    ('2026-03-02', 'Nunavut'                       , 1.89, 2.00, 2.10),  # [est: Yellowknife+0.55]

    # ── 2026-02-23 ───────────────────────────────────────────────────────────
    ('2026-02-23', 'British Columbia'              , 1.77, 1.88, 1.98),  # [NRCan Vancouver]
    ('2026-02-23', 'Alberta'                       , 1.19, 1.30, 1.40),  # [NRCan Calgary]
    ('2026-02-23', 'Saskatchewan'                  , 1.28, 1.39, 1.49),  # [NRCan Regina]
    ('2026-02-23', 'Manitoba'                      , 1.24, 1.35, 1.45),  # [NRCan Winnipeg]
    ('2026-02-23', 'Ontario'                       , 1.33, 1.44, 1.54),  # [NRCan Toronto]
    ('2026-02-23', 'Quebec'                        , 1.50, 1.61, 1.71),  # [NRCan Montreal]
    ('2026-02-23', 'New Brunswick'                 , 1.42, 1.53, 1.63),  # [est: Halifax+0.05]
    ('2026-02-23', 'Nova Scotia'                   , 1.37, 1.48, 1.58),  # [NRCan Halifax]
    ('2026-02-23', 'Prince Edward Island'          , 1.45, 1.56, 1.66),  # [est: Halifax+0.08]
    ('2026-02-23', 'Newfoundland & Labrador'       , 1.45, 1.56, 1.66),  # [NRCan St. Johns]
    ('2026-02-23', 'Yukon'                         , 1.49, 1.60, 1.70),  # [NRCan Whitehorse]
    ('2026-02-23', 'Northwest Territories'         , 1.33, 1.44, 1.54),  # [NRCan Yellowknife]
    ('2026-02-23', 'Nunavut'                       , 1.88, 1.99, 2.09),  # [est: Yellowknife+0.55]

    # ── 2026-02-16 ───────────────────────────────────────────────────────────
    ('2026-02-16', 'British Columbia'              , 1.72, 1.83, 1.93),  # [NRCan Vancouver]
    ('2026-02-16', 'Alberta'                       , 1.24, 1.35, 1.45),  # [NRCan Calgary]
    ('2026-02-16', 'Saskatchewan'                  , 1.28, 1.39, 1.49),  # [NRCan Regina]
    ('2026-02-16', 'Manitoba'                      , 1.22, 1.33, 1.43),  # [NRCan Winnipeg]
    ('2026-02-16', 'Ontario'                       , 1.33, 1.44, 1.54),  # [NRCan Toronto]
    ('2026-02-16', 'Quebec'                        , 1.50, 1.61, 1.71),  # [NRCan Montreal]
    ('2026-02-16', 'New Brunswick'                 , 1.42, 1.53, 1.63),  # [est: Halifax+0.05]
    ('2026-02-16', 'Nova Scotia'                   , 1.37, 1.48, 1.58),  # [NRCan Halifax]
    ('2026-02-16', 'Prince Edward Island'          , 1.45, 1.56, 1.66),  # [est: Halifax+0.08]
    ('2026-02-16', 'Newfoundland & Labrador'       , 1.45, 1.56, 1.66),  # [NRCan St. Johns]
    ('2026-02-16', 'Yukon'                         , 1.49, 1.60, 1.70),  # [NRCan Whitehorse]
    ('2026-02-16', 'Northwest Territories'         , 1.33, 1.44, 1.54),  # [NRCan Yellowknife]
    ('2026-02-16', 'Nunavut'                       , 1.88, 1.99, 2.09),  # [est: Yellowknife+0.55]

    # ── 2026-02-09 ───────────────────────────────────────────────────────────
    ('2026-02-09', 'British Columbia'              , 1.67, 1.78, 1.88),  # [NRCan Vancouver]
    ('2026-02-09', 'Alberta'                       , 1.23, 1.34, 1.44),  # [NRCan Calgary]
    ('2026-02-09', 'Saskatchewan'                  , 1.27, 1.38, 1.48),  # [NRCan Regina]
    ('2026-02-09', 'Manitoba'                      , 1.24, 1.35, 1.45),  # [NRCan Winnipeg]
    ('2026-02-09', 'Ontario'                       , 1.31, 1.42, 1.52),  # [NRCan Toronto]
    ('2026-02-09', 'Quebec'                        , 1.49, 1.60, 1.70),  # [NRCan Montreal]
    ('2026-02-09', 'New Brunswick'                 , 1.41, 1.52, 1.62),  # [est: Halifax+0.05]
    ('2026-02-09', 'Nova Scotia'                   , 1.36, 1.47, 1.57),  # [NRCan Halifax]
    ('2026-02-09', 'Prince Edward Island'          , 1.44, 1.55, 1.65),  # [est: Halifax+0.08]
    ('2026-02-09', 'Newfoundland & Labrador'       , 1.43, 1.54, 1.64),  # [NRCan St. Johns]
    ('2026-02-09', 'Yukon'                         , 1.49, 1.60, 1.70),  # [NRCan Whitehorse]
    ('2026-02-09', 'Northwest Territories'         , 1.33, 1.44, 1.54),  # [NRCan Yellowknife]
    ('2026-02-09', 'Nunavut'                       , 1.89, 2.00, 2.10),  # [est: Yellowknife+0.55]

    # ── 2026-02-02 ───────────────────────────────────────────────────────────
    ('2026-02-02', 'British Columbia'              , 1.61, 1.72, 1.82),  # [NRCan Vancouver]
    ('2026-02-02', 'Alberta'                       , 1.19, 1.30, 1.40),  # [NRCan Calgary]
    ('2026-02-02', 'Saskatchewan'                  , 1.20, 1.31, 1.41),  # [NRCan Regina]
    ('2026-02-02', 'Manitoba'                      , 1.21, 1.32, 1.42),  # [NRCan Winnipeg]
    ('2026-02-02', 'Ontario'                       , 1.30, 1.41, 1.51),  # [NRCan Toronto]
    ('2026-02-02', 'Quebec'                        , 1.48, 1.59, 1.69),  # [NRCan Montreal]
    ('2026-02-02', 'New Brunswick'                 , 1.39, 1.50, 1.60),  # [est: Halifax+0.05]
    ('2026-02-02', 'Nova Scotia'                   , 1.34, 1.45, 1.55),  # [NRCan Halifax]
    ('2026-02-02', 'Prince Edward Island'          , 1.42, 1.53, 1.63),  # [est: Halifax+0.08]
    ('2026-02-02', 'Newfoundland & Labrador'       , 1.42, 1.53, 1.63),  # [NRCan St. Johns]
    ('2026-02-02', 'Yukon'                         , 1.49, 1.60, 1.70),  # [NRCan Whitehorse]
    ('2026-02-02', 'Northwest Territories'         , 1.34, 1.45, 1.55),  # [NRCan Yellowknife]
    ('2026-02-02', 'Nunavut'                       , 1.89, 2.00, 2.10),  # [est: Yellowknife+0.55]

    # ── 2026-01-26 ───────────────────────────────────────────────────────────
    ('2026-01-26', 'British Columbia'              , 1.57, 1.68, 1.78),  # [NRCan Vancouver]
    ('2026-01-26', 'Alberta'                       , 1.23, 1.34, 1.44),  # [NRCan Calgary]
    ('2026-01-26', 'Saskatchewan'                  , 1.24, 1.35, 1.45),  # [NRCan Regina]
    ('2026-01-26', 'Manitoba'                      , 1.20, 1.31, 1.41),  # [NRCan Winnipeg]
    ('2026-01-26', 'Ontario'                       , 1.29, 1.40, 1.50),  # [NRCan Toronto]
    ('2026-01-26', 'Quebec'                        , 1.48, 1.59, 1.69),  # [NRCan Montreal]
    ('2026-01-26', 'New Brunswick'                 , 1.38, 1.49, 1.59),  # [est: Halifax+0.05]
    ('2026-01-26', 'Nova Scotia'                   , 1.33, 1.44, 1.54),  # [NRCan Halifax]
    ('2026-01-26', 'Prince Edward Island'          , 1.41, 1.52, 1.62),  # [est: Halifax+0.08]
    ('2026-01-26', 'Newfoundland & Labrador'       , 1.41, 1.52, 1.62),  # [NRCan St. Johns]
    ('2026-01-26', 'Yukon'                         , 1.49, 1.60, 1.70),  # [NRCan Whitehorse]
    ('2026-01-26', 'Northwest Territories'         , 1.33, 1.44, 1.54),  # [NRCan Yellowknife]
    ('2026-01-26', 'Nunavut'                       , 1.88, 1.99, 2.09),  # [est: Yellowknife+0.55]

    # ── 2026-01-19 ───────────────────────────────────────────────────────────
    ('2026-01-19', 'British Columbia'              , 1.55, 1.66, 1.76),  # [NRCan Vancouver]
    ('2026-01-19', 'Alberta'                       , 1.25, 1.36, 1.46),  # [NRCan Calgary]
    ('2026-01-19', 'Saskatchewan'                  , 1.25, 1.36, 1.46),  # [NRCan Regina]
    ('2026-01-19', 'Manitoba'                      , 1.22, 1.33, 1.43),  # [NRCan Winnipeg]
    ('2026-01-19', 'Ontario'                       , 1.29, 1.40, 1.50),  # [NRCan Toronto]
    ('2026-01-19', 'Quebec'                        , 1.48, 1.59, 1.69),  # [NRCan Montreal]
    ('2026-01-19', 'New Brunswick'                 , 1.35, 1.46, 1.56),  # [est: Halifax+0.05]
    ('2026-01-19', 'Nova Scotia'                   , 1.30, 1.41, 1.51),  # [NRCan Halifax]
    ('2026-01-19', 'Prince Edward Island'          , 1.38, 1.49, 1.59),  # [est: Halifax+0.08]
    ('2026-01-19', 'Newfoundland & Labrador'       , 1.39, 1.50, 1.60),  # [NRCan St. Johns]
    ('2026-01-19', 'Yukon'                         , 1.49, 1.60, 1.70),  # [NRCan Whitehorse]
    ('2026-01-19', 'Northwest Territories'         , 1.34, 1.45, 1.55),  # [NRCan Yellowknife]
    ('2026-01-19', 'Nunavut'                       , 1.89, 2.00, 2.10),  # [est: Yellowknife+0.55]

    # ── 2026-01-12 ───────────────────────────────────────────────────────────
    ('2026-01-12', 'British Columbia'              , 1.49, 1.60, 1.70),  # [NRCan Vancouver]
    ('2026-01-12', 'Alberta'                       , 1.23, 1.34, 1.44),  # [NRCan Calgary]
    ('2026-01-12', 'Saskatchewan'                  , 1.21, 1.32, 1.42),  # [NRCan Regina]
    ('2026-01-12', 'Manitoba'                      , 1.18, 1.29, 1.39),  # [NRCan Winnipeg]
    ('2026-01-12', 'Ontario'                       , 1.26, 1.37, 1.47),  # [NRCan Toronto]
    ('2026-01-12', 'Quebec'                        , 1.45, 1.56, 1.66),  # [NRCan Montreal]
    ('2026-01-12', 'New Brunswick'                 , 1.32, 1.43, 1.53),  # [est: Halifax+0.05]
    ('2026-01-12', 'Nova Scotia'                   , 1.27, 1.38, 1.48),  # [NRCan Halifax]
    ('2026-01-12', 'Prince Edward Island'          , 1.35, 1.46, 1.56),  # [est: Halifax+0.08]
    ('2026-01-12', 'Newfoundland & Labrador'       , 1.36, 1.47, 1.57),  # [NRCan St. Johns]
    ('2026-01-12', 'Yukon'                         , 1.49, 1.60, 1.70),  # [NRCan Whitehorse]
    ('2026-01-12', 'Northwest Territories'         , 1.34, 1.45, 1.55),  # [NRCan Yellowknife]
    ('2026-01-12', 'Nunavut'                       , 1.89, 2.00, 2.10),  # [est: Yellowknife+0.55]

    # ── 2026-01-05 ───────────────────────────────────────────────────────────
    ('2026-01-05', 'British Columbia'              , 1.45, 1.56, 1.66),  # [NRCan Vancouver]
    ('2026-01-05', 'Alberta'                       , 1.17, 1.28, 1.38),  # [NRCan Calgary]
    ('2026-01-05', 'Saskatchewan'                  , 1.19, 1.30, 1.40),  # [NRCan Regina]
    ('2026-01-05', 'Manitoba'                      , 1.11, 1.22, 1.32),  # [NRCan Winnipeg]
    ('2026-01-05', 'Ontario'                       , 1.23, 1.34, 1.44),  # [NRCan Toronto]
    ('2026-01-05', 'Quebec'                        , 1.43, 1.54, 1.64),  # [NRCan Montreal]
    ('2026-01-05', 'New Brunswick'                 , 1.32, 1.43, 1.53),  # [est: Halifax+0.05]
    ('2026-01-05', 'Nova Scotia'                   , 1.27, 1.38, 1.48),  # [NRCan Halifax]
    ('2026-01-05', 'Prince Edward Island'          , 1.35, 1.46, 1.56),  # [est: Halifax+0.08]
    ('2026-01-05', 'Newfoundland & Labrador'       , 1.37, 1.48, 1.58),  # [NRCan St. Johns]
    ('2026-01-05', 'Yukon'                         , 1.49, 1.60, 1.70),  # [NRCan Whitehorse]
    ('2026-01-05', 'Northwest Territories'         , 1.35, 1.46, 1.56),  # [NRCan Yellowknife]
    ('2026-01-05', 'Nunavut'                       , 1.90, 2.01, 2.11),  # [est: Yellowknife+0.55]
]

YELLOW_ROWS = [6, 8, 12, 19, 21, 25, 32, 34, 38, 45, 47, 51, 58, 60, 64, 71, 73, 77, 84, 86, 90, 97, 99, 103, 110, 112, 116, 123, 125, 129, 136, 138, 142, 149, 151, 155, 162, 164, 168, 175, 177, 181, 188, 190, 194, 201, 203, 207, 214, 216, 220, 227, 229, 233, 240, 242, 246, 253, 255, 259, 266, 268, 272]

def main():
    print("Connecting to Google Sheets...")
    gc = get_client()
    sh = gc.open_by_key(SPREADSHEET_ID)

    needed_rows = max(len(ROWS) + 200, 500)
    try:
        ws = sh.worksheet('canada')
        print("Found existing Canada sheet — resizing and clearing it.")
        ws.resize(rows=needed_rows, cols=6)
        ws.clear()
    except gspread.exceptions.WorksheetNotFound:
        print("Creating new Canada sheet...")
        ws = sh.add_worksheet(title='canada', rows=needed_rows, cols=6)

    time.sleep(1)

    all_rows = [HEADER] + [list(r) for r in ROWS]
    batch_size = 500
    for i in range(0, len(all_rows), batch_size):
        batch = all_rows[i:i+batch_size]
        ws.update(range_name=f'A{i+1}', values=batch, value_input_option='USER_ENTERED')
        time.sleep(1)

    last_row = len(all_rows) + 10
    ws.format(f'A1:E{last_row}', {'horizontalAlignment': 'LEFT', 'textFormat': {'bold': False}})
    ws.format(f'C2:E{last_row}', {'numberFormat': {'type': 'NUMBER', 'pattern': '0.00'}})

    yellow = {'backgroundColor': {'red': 1.0, 'green': 0.95, 'blue': 0.4}}
    for i in YELLOW_ROWS:
        ws.format(f'A{i+2}:E{i+2}', yellow)
        time.sleep(0.3)

    dates = sorted(set(r[0] for r in ROWS), reverse=True)
    print(f"\n✅ Canada sheet written — {len(ROWS)} rows + header.")
    print(f"   {len(dates)} weekly snapshots: {dates[0]} → {dates[-1]}  [{len(ROWS)//len(dates)} provinces/territories]")
    print("Regular: CAD/litre from NRCan city data. Premium/Diesel: estimated.")
    print("Source: NRCan weekly (natural-resources.canada.ca/domestic-international-markets/transportation-fuel-prices)")

if __name__ == '__main__':
    main()
