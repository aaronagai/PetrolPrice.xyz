/**
 * Shared helpers for the public REST API (`/api/v1/*`).
 *
 * Why this file exists:
 * - `/api/v1/prices` and `/api/v1/countries` both run on Vercel Edge runtime and need the same
 *   country registry, CSV parsing, and per-country aggregation logic.
 * - We deliberately *do not* duplicate the spreadsheet id: v1 routes fan out to the existing
 *   same-origin `/api/sheet?sheet=…` (and `/api/my-fuel` for Malaysia) proxies, which already
 *   hold the canonical `DEFAULT_SHEET_ID` and apply CDN-friendly cache headers.
 * - Web-only globals (`window`, `localStorage`, `document`) and the larger surface of
 *   `assets/utils.js` aren't safe to import here, so we ship a minimal subset.
 *
 * Aggregation strategy for v1 (documented in `api.html`):
 *   1. Per-country, pick the latest publishable `date` across all rows (with the same
 *      14-day "future date" guard the dashboard uses).
 *   2. For each output fuel key (`RON95`, `RON97`, `diesel`):
 *        - National sheets   → take the value from the latest row.
 *        - Regional sheets  (US states, MY peninsular/east, CA provinces, MX states,
 *          ID cities, VN areas, LA provinces, MM regions, IN regions) → simple arithmetic
 *          mean across all rows on that latest date.
 *        - Provider sheets  (SG, HK) → arithmetic mean across providers on that latest date.
 *   3. Prices are returned in the **local currency per litre**, exactly as published by the
 *      upstream feed (no FX conversion). USA / Canada / Mexico sheets publish in `USD/gal`,
 *      `CAD/L`, and `MXN/L` respectively (USA is converted to `USD/L` here so the unit is
 *      consistent across the API).
 */

import { applySheetFuelColumnRemap } from './fuel-column-remap.js';
import { splitCSVLine } from './csv-line.js';

const PER_REGION_KEY_BY_COUNTRY = {
  // ISO2 → region column name in the sheet (after canonicalization).
  US: 'state',
  CA: 'province',
  MX: 'state',
  AU: 'state',
  NZ: 'region',
  MY: null,   // MY uses the my-fuel API, not a sheet.
  ID: 'city',
  VN: 'area',
  LA: 'province',
  MM: 'region',
  IN: 'region',
  SG: 'provider',
  HK: 'provider',
  ZA: 'zone',
};

const US_GALLON_LITERS = 3.785411784;

/**
 * Country registry. Order is preserved when serializing the all-countries response.
 *
 * Fields:
 *   - `name`     — display name (matches `COUNTRIES[].name` in `assets/config.js`).
 *   - `iso2`     — ISO 3166-1 alpha-2 code (case-sensitive uppercase).
 *   - `currency` — ISO 4217 code of the price values returned.
 *   - `source`   — `sheet` (Google Sheet tab via `/api/sheet`) or `my-fuel` (`/api/my-fuel`).
 *   - `sheet`    — Google Sheet tab name (matches `ALLOWED_SHEETS` in `api/sheet.js`).
 *                  Omitted for `source: 'my-fuel'`.
 *   - `unit`     — `L` for litre, `gal` for US gallon (only USA). Converted to L on output
 *                  so the response unit is always per litre.
 *   - `map`      — `{ RON95?, RON97?, diesel? }` selectors. Each value is an array of
 *                  canonical column names tried in order — first present wins. If none match,
 *                  the key is omitted from the response (not set to null) to avoid leaking
 *                  "I don't know" as "0".
 */
const COUNTRIES = [
  { iso2: 'MY', name: 'Malaysia',          currency: 'MYR', source: 'my-fuel',
    map: { RON95: ['ron95'], RON97: ['ron97'], diesel: ['diesel'], diesel_plus: ['diesel_b7'], diesel_budi: ['diesel_budi'] } },
  { iso2: 'SG', name: 'Singapore',         currency: 'SGD', source: 'sheet', sheet: 'Singapore',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BN', name: 'Brunei',            currency: 'BND', source: 'sheet', sheet: 'Brunei',
    map: { RON95: ['gasoline'], RON97: ['gasoline_premium', 'vpower_gasoline'], diesel: ['diesel', 'vpower_diesel'] } },
  { iso2: 'ID', name: 'Indonesia',         currency: 'IDR', source: 'sheet', sheet: 'Indonesia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel', 'premium_diesel'] } },
  { iso2: 'TH', name: 'Thailand',          currency: 'THB', source: 'sheet', sheet: 'Thailand',
    map: { RON95: ['gasohol_95'], RON97: ['e85'], diesel: ['diesel'] } },
  { iso2: 'PH', name: 'Philippines',       currency: 'PHP', source: 'sheet', sheet: 'Philippines',
    map: { RON95: ['ron95'], diesel: ['diesel'] } },
  { iso2: 'VN', name: 'Vietnam',           currency: 'VND', source: 'sheet', sheet: 'Vietnam',
    map: { RON95: ['ron95_v'], RON97: ['ron95_iii'], diesel: ['diesel_euro5', 'diesel_euro2'] } },
  { iso2: 'KH', name: 'Cambodia',          currency: 'KHR', source: 'sheet', sheet: 'Cambodia',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'LA', name: 'Laos',              currency: 'LAK', source: 'sheet', sheet: 'Laos',
    map: { RON95: ['gasoline_95'], RON97: ['gasoline_98'], diesel: ['diesel'] } },
  { iso2: 'MM', name: 'Myanmar',           currency: 'MMK', source: 'sheet', sheet: 'Myanmar',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'TL', name: 'Timor-Leste',       currency: 'USD', source: 'sheet', sheet: 'Timor-Leste',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'CN', name: 'China',             currency: 'CNY', source: 'sheet', sheet: 'China',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'TW', name: 'Taiwan',            currency: 'TWD', source: 'sheet', sheet: 'Taiwan',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'JP', name: 'Japan',             currency: 'JPY', source: 'sheet', sheet: 'Japan',
    map: { RON95: ['ron90'], RON97: ['ron96'], diesel: ['diesel'] } },
  { iso2: 'KR', name: 'South Korea',       currency: 'KRW', source: 'sheet', sheet: 'South Korea',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'HK', name: 'Hong Kong',         currency: 'HKD', source: 'sheet', sheet: 'Hong Kong',
    map: { RON95: ['standard_petrol'], RON97: ['premium_petrol'], diesel: ['diesel'] } },
  { iso2: 'IN', name: 'India',             currency: 'INR', source: 'sheet', sheet: 'India',
    map: { RON95: ['ron91', 'ron92', 'ron95'], diesel: ['diesel'] } },
  { iso2: 'MN', name: 'Mongolia',          currency: 'MNT', source: 'sheet', sheet: 'Mongolia',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'PK', name: 'Pakistan',          currency: 'PKR', source: 'sheet', sheet: 'Pakistan',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'BD', name: 'Bangladesh',        currency: 'BDT', source: 'sheet', sheet: 'Bangladesh',
    map: { RON95: ['ron95'], diesel: ['diesel'] } },
  { iso2: 'LK', name: 'Sri Lanka',         currency: 'LKR', source: 'sheet', sheet: 'Sri Lanka',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'NP', name: 'Nepal',             currency: 'NPR', source: 'sheet', sheet: 'Nepal',
    map: { RON95: ['ron91', 'ron92'], diesel: ['diesel'] } },
  { iso2: 'BT', name: 'Bhutan',            currency: 'BTN', source: 'sheet', sheet: 'Bhutan',
    map: { RON95: ['ron91', 'ron92'], diesel: ['diesel'] } },
  { iso2: 'MV', name: 'Maldives',          currency: 'MVR', source: 'sheet', sheet: 'Maldives',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'AF', name: 'Afghanistan',       currency: 'AFN', source: 'sheet', sheet: 'Afghanistan',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'KZ', name: 'Kazakhstan',        currency: 'KZT', source: 'sheet', sheet: 'Kazakhstan',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'UZ', name: 'Uzbekistan',        currency: 'UZS', source: 'sheet', sheet: 'Uzbekistan',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'KG', name: 'Kyrgyzstan',        currency: 'KGS', source: 'sheet', sheet: 'Kyrgyzstan',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'TJ', name: 'Tajikistan',        currency: 'TJS', source: 'sheet', sheet: 'Tajikistan',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'TM', name: 'Turkmenistan',      currency: 'TMT', source: 'sheet', sheet: 'Turkmenistan',
    map: { RON95: ['ron92'], RON97: ['ron95'], diesel: ['diesel'] } },
  { iso2: 'AE', name: 'United Arab Emirates', currency: 'AED', source: 'sheet', sheet: 'UAE',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SA', name: 'Saudi Arabia',      currency: 'SAR', source: 'sheet', sheet: 'Saudi Arabia',
    map: { RON95: ['ron95'], diesel: ['diesel'] } },
  { iso2: 'QA', name: 'Qatar',             currency: 'QAR', source: 'sheet', sheet: 'Qatar',
    map: { RON95: ['ron95'], diesel: ['diesel'] } },
  { iso2: 'KW', name: 'Kuwait',            currency: 'KWD', source: 'sheet', sheet: 'Kuwait',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BH', name: 'Bahrain',           currency: 'BHD', source: 'sheet', sheet: 'Bahrain',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'OM', name: 'Oman',              currency: 'OMR', source: 'sheet', sheet: 'Oman',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'IL', name: 'Israel',            currency: 'ILS', source: 'sheet', sheet: 'Israel',
    map: { RON95: ['ron95'] } },
  { iso2: 'JO', name: 'Jordan',            currency: 'JOD', source: 'sheet', sheet: 'Jordan',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'LB', name: 'Lebanon',           currency: 'LBP', source: 'sheet', sheet: 'Lebanon',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'IQ', name: 'Iraq',              currency: 'IQD', source: 'sheet', sheet: 'Iraq',
    // Legacy Iraq tab exposed ron95/ron98 (premium_95/super_98); the tab is now a
    // standardized [date, regular, premium, diesel] sheet whose remap yields ron92.
    map: { RON95: ['ron95', 'ron92'], RON97: ['ron98', 'premium'], diesel: ['diesel'] } },
  { iso2: 'IR', name: 'Iran',              currency: 'IRR', source: 'sheet', sheet: 'Iran',
    map: { RON95: ['ron95'], RON97: ['ron98'] } },
  { iso2: 'YE', name: 'Yemen',             currency: 'YER', source: 'sheet', sheet: 'Yemen',
    map: { RON95: ['ron92'], diesel: ['diesel'] } },
  { iso2: 'US', name: 'United States',     currency: 'USD', source: 'sheet', sheet: 'USA', unit: 'gal',
    map: { RON95: ['midgrade', 'ron92'], RON97: ['premium'], diesel: ['diesel'] } },
  { iso2: 'CA', name: 'Canada',            currency: 'CAD', source: 'sheet', sheet: 'Canada',
    map: { RON95: ['ron92'], RON97: ['premium'], diesel: ['diesel'] } },
  { iso2: 'MX', name: 'Mexico',            currency: 'MXN', source: 'sheet', sheet: 'Mexico',
    map: { RON95: ['regular', 'ron92'], RON97: ['premium'], diesel: ['diesel'] } },
  { iso2: 'GT', name: 'Guatemala',         currency: 'GTQ', source: 'sheet', sheet: 'Guatemala',
    map: { RON95: ['ron92'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CR', name: 'Costa Rica',        currency: 'CRC', source: 'sheet', sheet: 'Costa Rica',
    map: { RON95: ['ron92'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'PA', name: 'Panama',            currency: 'PAB', source: 'sheet', sheet: 'Panama',
    map: { RON95: ['ron92'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'AU', name: 'Australia',         currency: 'AUD', source: 'sheet', sheet: 'Australia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GB', name: 'United Kingdom',    currency: 'GBP', source: 'sheet', sheet: 'UK',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'IE', name: 'Ireland',           currency: 'EUR', source: 'sheet', sheet: 'Ireland',
    map: { RON95: ['ron95'], diesel: ['diesel'] } },
  { iso2: 'FR', name: 'France',            currency: 'EUR', source: 'sheet', sheet: 'France',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'DE', name: 'Germany',           currency: 'EUR', source: 'sheet', sheet: 'Germany',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'NL', name: 'Netherlands',       currency: 'EUR', source: 'sheet', sheet: 'Netherlands',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BE', name: 'Belgium',           currency: 'EUR', source: 'sheet', sheet: 'Belgium',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CH', name: 'Switzerland',       currency: 'CHF', source: 'sheet', sheet: 'Switzerland',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'AT', name: 'Austria',           currency: 'EUR', source: 'sheet', sheet: 'Austria',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'IT', name: 'Italy',             currency: 'EUR', source: 'sheet', sheet: 'Italy',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'ES', name: 'Spain',             currency: 'EUR', source: 'sheet', sheet: 'Spain',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'PT', name: 'Portugal',          currency: 'EUR', source: 'sheet', sheet: 'Portugal',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'NZ', name: 'New Zealand',       currency: 'NZD', source: 'sheet', sheet: 'New Zealand',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'FJ', name: 'Fiji',              currency: 'FJD', source: 'sheet', sheet: 'Fiji',
    map: { RON95: ['ron95'], diesel: ['diesel'] } },
  { iso2: 'WS', name: 'Samoa',             currency: 'WST', source: 'sheet', sheet: 'Samoa',
    map: { RON95: ['ron95'], diesel: ['diesel'] } },
  { iso2: 'TO', name: 'Tonga',             currency: 'TOP', source: 'sheet', sheet: 'Tonga',
    map: { RON95: ['ron95'], diesel: ['diesel'] } },
  { iso2: 'DK', name: 'Denmark',           currency: 'DKK', source: 'sheet', sheet: 'Denmark',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'NO', name: 'Norway',            currency: 'NOK', source: 'sheet', sheet: 'Norway',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SE', name: 'Sweden',            currency: 'SEK', source: 'sheet', sheet: 'Sweden',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'FI', name: 'Finland',           currency: 'EUR', source: 'sheet', sheet: 'Finland',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'PL', name: 'Poland',            currency: 'PLN', source: 'sheet', sheet: 'Poland',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CZ', name: 'Czechia',           currency: 'CZK', source: 'sheet', sheet: 'Czechia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'AL', name: 'Albania', currency: 'ALL', source: 'sheet', sheet: 'Albania',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'DZ', name: 'Algeria', currency: 'DZD', source: 'sheet', sheet: 'Algeria',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'AD', name: 'Andorra', currency: 'EUR', source: 'sheet', sheet: 'Andorra',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'AO', name: 'Angola', currency: 'AOA', source: 'sheet', sheet: 'Angola',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'AG', name: 'Antigua and Barbuda', currency: 'XCD', source: 'sheet', sheet: 'Antigua and Barbuda',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'AR', name: 'Argentina', currency: 'ARS', source: 'sheet', sheet: 'Argentina',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'AM', name: 'Armenia', currency: 'AMD', source: 'sheet', sheet: 'Armenia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'AZ', name: 'Azerbaijan', currency: 'AZN', source: 'sheet', sheet: 'Azerbaijan',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BS', name: 'Bahamas', currency: 'BSD', source: 'sheet', sheet: 'Bahamas',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BB', name: 'Barbados', currency: 'BBD', source: 'sheet', sheet: 'Barbados',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BY', name: 'Belarus', currency: 'BYN', source: 'sheet', sheet: 'Belarus',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BZ', name: 'Belize', currency: 'BZD', source: 'sheet', sheet: 'Belize',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BJ', name: 'Benin', currency: 'XOF', source: 'sheet', sheet: 'Benin',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BO', name: 'Bolivia', currency: 'BOB', source: 'sheet', sheet: 'Bolivia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BA', name: 'Bosnia and Herzegovina', currency: 'BAM', source: 'sheet', sheet: 'Bosnia and Herzegovina',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BW', name: 'Botswana', currency: 'BWP', source: 'sheet', sheet: 'Botswana',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BR', name: 'Brazil', currency: 'BRL', source: 'sheet', sheet: 'Brazil',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BG', name: 'Bulgaria', currency: 'BGN', source: 'sheet', sheet: 'Bulgaria',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BF', name: 'Burkina Faso', currency: 'XOF', source: 'sheet', sheet: 'Burkina Faso',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'BI', name: 'Burundi', currency: 'BIF', source: 'sheet', sheet: 'Burundi',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CM', name: 'Cameroon', currency: 'XAF', source: 'sheet', sheet: 'Cameroon',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CV', name: 'Cabo Verde', currency: 'CVE', source: 'sheet', sheet: 'Cabo Verde',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CF', name: 'Central African Republic', currency: 'XAF', source: 'sheet', sheet: 'Central African Republic',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'TD', name: 'Chad', currency: 'XAF', source: 'sheet', sheet: 'Chad',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CL', name: 'Chile', currency: 'CLP', source: 'sheet', sheet: 'Chile',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CO', name: 'Colombia', currency: 'COP', source: 'sheet', sheet: 'Colombia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'KM', name: 'Comoros', currency: 'KMF', source: 'sheet', sheet: 'Comoros',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CD', name: 'Democratic Republic of the Congo', currency: 'CDF', source: 'sheet', sheet: 'Democratic Republic of the Congo',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CG', name: 'Republic of the Congo', currency: 'XAF', source: 'sheet', sheet: 'Republic of the Congo',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CI', name: "Côte d'Ivoire", currency: 'XOF', source: 'sheet', sheet: "Côte d'Ivoire",
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'HR', name: 'Croatia', currency: 'EUR', source: 'sheet', sheet: 'Croatia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CU', name: 'Cuba', currency: 'CUP', source: 'sheet', sheet: 'Cuba',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'CY', name: 'Cyprus', currency: 'EUR', source: 'sheet', sheet: 'Cyprus',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'DJ', name: 'Djibouti', currency: 'DJF', source: 'sheet', sheet: 'Djibouti',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'DM', name: 'Dominica', currency: 'XCD', source: 'sheet', sheet: 'Dominica',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'DO', name: 'Dominican Republic', currency: 'DOP', source: 'sheet', sheet: 'Dominican Republic',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'EC', name: 'Ecuador', currency: 'USD', source: 'sheet', sheet: 'Ecuador',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'EG', name: 'Egypt', currency: 'EGP', source: 'sheet', sheet: 'Egypt',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SV', name: 'El Salvador', currency: 'USD', source: 'sheet', sheet: 'El Salvador',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GQ', name: 'Equatorial Guinea', currency: 'XAF', source: 'sheet', sheet: 'Equatorial Guinea',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'ER', name: 'Eritrea', currency: 'ERN', source: 'sheet', sheet: 'Eritrea',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'EE', name: 'Estonia', currency: 'EUR', source: 'sheet', sheet: 'Estonia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SZ', name: 'Eswatini', currency: 'SZL', source: 'sheet', sheet: 'Eswatini',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'ET', name: 'Ethiopia', currency: 'ETB', source: 'sheet', sheet: 'Ethiopia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GA', name: 'Gabon', currency: 'XAF', source: 'sheet', sheet: 'Gabon',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GM', name: 'Gambia', currency: 'GMD', source: 'sheet', sheet: 'Gambia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GE', name: 'Georgia', currency: 'GEL', source: 'sheet', sheet: 'Georgia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GH', name: 'Ghana', currency: 'GHS', source: 'sheet', sheet: 'Ghana',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GR', name: 'Greece', currency: 'EUR', source: 'sheet', sheet: 'Greece',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GD', name: 'Grenada', currency: 'XCD', source: 'sheet', sheet: 'Grenada',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GN', name: 'Guinea', currency: 'GNF', source: 'sheet', sheet: 'Guinea',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GW', name: 'Guinea-Bissau', currency: 'XOF', source: 'sheet', sheet: 'Guinea-Bissau',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'GY', name: 'Guyana', currency: 'GYD', source: 'sheet', sheet: 'Guyana',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'HT', name: 'Haiti', currency: 'HTG', source: 'sheet', sheet: 'Haiti',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'HN', name: 'Honduras', currency: 'HNL', source: 'sheet', sheet: 'Honduras',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'IS', name: 'Iceland', currency: 'ISK', source: 'sheet', sheet: 'Iceland',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'JM', name: 'Jamaica', currency: 'JMD', source: 'sheet', sheet: 'Jamaica',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'KE', name: 'Kenya', currency: 'KES', source: 'sheet', sheet: 'Kenya',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'KI', name: 'Kiribati', currency: 'AUD', source: 'sheet', sheet: 'Kiribati',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'LV', name: 'Latvia', currency: 'EUR', source: 'sheet', sheet: 'Latvia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'LS', name: 'Lesotho', currency: 'LSL', source: 'sheet', sheet: 'Lesotho',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'LR', name: 'Liberia', currency: 'LRD', source: 'sheet', sheet: 'Liberia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'LY', name: 'Libya', currency: 'LYD', source: 'sheet', sheet: 'Libya',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'LI', name: 'Liechtenstein', currency: 'CHF', source: 'sheet', sheet: 'Liechtenstein',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'LT', name: 'Lithuania', currency: 'EUR', source: 'sheet', sheet: 'Lithuania',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'LU', name: 'Luxembourg', currency: 'EUR', source: 'sheet', sheet: 'Luxembourg',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MO', name: 'Macau', currency: 'MOP', source: 'sheet', sheet: 'Macau',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MG', name: 'Madagascar', currency: 'MGA', source: 'sheet', sheet: 'Madagascar',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MW', name: 'Malawi', currency: 'MWK', source: 'sheet', sheet: 'Malawi',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'ML', name: 'Mali', currency: 'XOF', source: 'sheet', sheet: 'Mali',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MT', name: 'Malta', currency: 'EUR', source: 'sheet', sheet: 'Malta',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MH', name: 'Marshall Islands', currency: 'USD', source: 'sheet', sheet: 'Marshall Islands',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MR', name: 'Mauritania', currency: 'MRU', source: 'sheet', sheet: 'Mauritania',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MU', name: 'Mauritius', currency: 'MUR', source: 'sheet', sheet: 'Mauritius',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'FM', name: 'Micronesia', currency: 'USD', source: 'sheet', sheet: 'Micronesia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MD', name: 'Moldova', currency: 'MDL', source: 'sheet', sheet: 'Moldova',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MC', name: 'Monaco', currency: 'EUR', source: 'sheet', sheet: 'Monaco',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'ME', name: 'Montenegro', currency: 'EUR', source: 'sheet', sheet: 'Montenegro',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MA', name: 'Morocco', currency: 'MAD', source: 'sheet', sheet: 'Morocco',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MZ', name: 'Mozambique', currency: 'MZN', source: 'sheet', sheet: 'Mozambique',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'NA', name: 'Namibia', currency: 'NAD', source: 'sheet', sheet: 'Namibia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'NR', name: 'Nauru', currency: 'AUD', source: 'sheet', sheet: 'Nauru',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'NI', name: 'Nicaragua', currency: 'NIO', source: 'sheet', sheet: 'Nicaragua',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'NE', name: 'Niger', currency: 'XOF', source: 'sheet', sheet: 'Niger',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'NG', name: 'Nigeria', currency: 'NGN', source: 'sheet', sheet: 'Nigeria',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'MK', name: 'North Macedonia', currency: 'MKD', source: 'sheet', sheet: 'North Macedonia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'PW', name: 'Palau', currency: 'USD', source: 'sheet', sheet: 'Palau',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'PG', name: 'Papua New Guinea', currency: 'PGK', source: 'sheet', sheet: 'Papua New Guinea',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'PY', name: 'Paraguay', currency: 'PYG', source: 'sheet', sheet: 'Paraguay',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'PE', name: 'Peru', currency: 'PEN', source: 'sheet', sheet: 'Peru',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'RO', name: 'Romania', currency: 'RON', source: 'sheet', sheet: 'Romania',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'RU', name: 'Russia', currency: 'RUB', source: 'sheet', sheet: 'Russia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'RW', name: 'Rwanda', currency: 'RWF', source: 'sheet', sheet: 'Rwanda',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'KN', name: 'Saint Kitts and Nevis', currency: 'XCD', source: 'sheet', sheet: 'Saint Kitts and Nevis',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'LC', name: 'Saint Lucia', currency: 'XCD', source: 'sheet', sheet: 'Saint Lucia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'VC', name: 'Saint Vincent and the Grenadines', currency: 'XCD', source: 'sheet', sheet: 'Saint Vincent and the Grenadines',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SM', name: 'San Marino', currency: 'EUR', source: 'sheet', sheet: 'San Marino',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'ST', name: 'Sao Tome and Principe', currency: 'STN', source: 'sheet', sheet: 'Sao Tome and Principe',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SN', name: 'Senegal', currency: 'XOF', source: 'sheet', sheet: 'Senegal',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'RS', name: 'Serbia', currency: 'RSD', source: 'sheet', sheet: 'Serbia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SC', name: 'Seychelles', currency: 'SCR', source: 'sheet', sheet: 'Seychelles',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SL', name: 'Sierra Leone', currency: 'SLE', source: 'sheet', sheet: 'Sierra Leone',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SK', name: 'Slovakia', currency: 'EUR', source: 'sheet', sheet: 'Slovakia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SI', name: 'Slovenia', currency: 'EUR', source: 'sheet', sheet: 'Slovenia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SB', name: 'Solomon Islands', currency: 'SBD', source: 'sheet', sheet: 'Solomon Islands',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SO', name: 'Somalia', currency: 'SOS', source: 'sheet', sheet: 'Somalia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'ZA', name: 'South Africa', currency: 'ZAR', source: 'sheet', sheet: 'South Africa', perRegion: 'zone',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SS', name: 'South Sudan', currency: 'SSP', source: 'sheet', sheet: 'South Sudan',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SD', name: 'Sudan', currency: 'SDG', source: 'sheet', sheet: 'Sudan',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SR', name: 'Suriname', currency: 'SRD', source: 'sheet', sheet: 'Suriname',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'SY', name: 'Syria', currency: 'SYP', source: 'sheet', sheet: 'Syria',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'TZ', name: 'Tanzania', currency: 'TZS', source: 'sheet', sheet: 'Tanzania',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'TG', name: 'Togo', currency: 'XOF', source: 'sheet', sheet: 'Togo',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'TT', name: 'Trinidad and Tobago', currency: 'TTD', source: 'sheet', sheet: 'Trinidad and Tobago',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'TN', name: 'Tunisia', currency: 'TND', source: 'sheet', sheet: 'Tunisia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'TR', name: 'Turkey', currency: 'TRY', source: 'sheet', sheet: 'Turkey',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'TV', name: 'Tuvalu', currency: 'AUD', source: 'sheet', sheet: 'Tuvalu',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'UG', name: 'Uganda', currency: 'UGX', source: 'sheet', sheet: 'Uganda',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'UA', name: 'Ukraine', currency: 'UAH', source: 'sheet', sheet: 'Ukraine',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'UY', name: 'Uruguay', currency: 'UYU', source: 'sheet', sheet: 'Uruguay',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'VU', name: 'Vanuatu', currency: 'VUV', source: 'sheet', sheet: 'Vanuatu',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'VA', name: 'Vatican', currency: 'EUR', source: 'sheet', sheet: 'Vatican',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'VE', name: 'Venezuela', currency: 'VES', source: 'sheet', sheet: 'Venezuela',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'ZM', name: 'Zambia', currency: 'ZMW', source: 'sheet', sheet: 'Zambia',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'ZW', name: 'Zimbabwe', currency: 'ZWL', source: 'sheet', sheet: 'Zimbabwe',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
  { iso2: 'HU', name: 'Hungary',           currency: 'HUF', source: 'sheet', sheet: 'Hungary',
    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },
];

const COUNTRIES_BY_ISO2 = Object.freeze(
  COUNTRIES.reduce((acc, c) => {
    acc[c.iso2] = c;
    return acc;
  }, /** @type {Record<string, any>} */({})),
);

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(status, payload, extraHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(),
      ...(extraHeaders || {}),
    },
  });
}

function preflightResponse() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

/**
 * Lightweight column-header → canonical-key mapper. Mirrors the subset of
 * `canonicalFuelHeader` in `assets/utils.js` that v1 needs (date / region columns +
 * the fuel column aliases used by the per-country `map` selectors above).
 */
function canonHeader(h) {
  const raw = String(h == null ? '' : h).replace(/^\ufeff/g, '').trim();
  if (!raw) return '';
  const low = raw.toLowerCase();
  if (/\bdate\b/i.test(raw) && !/update/i.test(raw)) return 'date';
  if (/^state$/i.test(low) || /^estado$/i.test(low)) return 'state';
  if (/^province$/i.test(low)) return 'province';
  if (/^region$/i.test(low)) return 'region';
  if (/^area(\s*[_-]?\s*\d+)?$/i.test(low) || /pricing\s*area/i.test(low)) return 'area';
  if (/indonesia.*city|region.*city|^city$/i.test(low)) return 'city';
  if (/^provider$/i.test(low) || /daily provider/i.test(low)) return 'provider';
  // Gulf brand-specific RON columns.
  if (/^eplus_91$|^regular_91$|^premium_91$|^gasoline_m91$/i.test(low)) return 'ron91';
  if (/^special_95$|^premium_95$|^super_95$|^gasoline_m95$/i.test(low)) return 'ron95';
  if (/^super_98$|^ultra_98$|^ultimax_98$/i.test(low)) return 'ron98';
  // Jordan / Lebanon.
  if (/^gasoline_90$/i.test(low)) return 'ron90';
  if (/^gasoline_95$/i.test(low)) return 'ron95';
  if (/^gasoline_98$/i.test(low)) return 'ron98';
  /* Standardized national tabs: Entry / Regular / Premium / Diesel (remapped after parse). */
  if (/^entry$/i.test(low)) return 'entry';
  if (/^regular$/i.test(low)) return 'regular';
  if (/^premium$/i.test(low) && !/\bpetrol\b/i.test(raw) && !/\bdiesel\b/i.test(low)) return 'premium';
  if (/^premium_plus$/i.test(low)) return 'premium_plus';
  if (/^diesel_plus$/i.test(low)) return 'diesel_plus';
  /* Iraq legacy tab (`regular`, `premium_95`, `super_98` without an `entry` column). */
  if (/^premium_95$/i.test(low)) return 'ron95';
  if (/^super_98$/i.test(low)) return 'ron98';
  // Jordan / Lebanon (legacy gasoline_* before generic petrol rule).
  if (/^midgrade$/i.test(low)) return 'midgrade';
  // Iran tiered pricing.
  if (/^gasoline_tier1$/i.test(low)) return 'ron92';
  if (/^gasoline_tier2$/i.test(low)) return 'ron95';
  if (/^gasoline_tier3$/i.test(low)) return 'ron98';
  // Central Asia.
  if (/^a92$/i.test(low) || /^ai92$/i.test(low)) return 'ron92';
  if (/^a95$/i.test(low) || /^ai95$/i.test(low)) return 'ron95';
  // Indonesia.
  if (/^pertamax\s+turbo\b/i.test(raw)) return 'pertamax_turbo';
  if (/^pertamax\b/i.test(raw)) return 'pertamax';
  if (/^pertalite\b/i.test(raw)) return 'pertalite';
  if (/^dexlite\b/i.test(raw)) return 'dexlite';
  if (/^pertamina\s*dex\b/i.test(raw)) return 'pertamina_dex';
  // Vietnam / Thailand area-keyed fuels.
  if (/^gasohol_95$/i.test(low)) return 'gasohol_95';
  if (/^gasohol_91$/i.test(low)) return 'gasohol_91';
  if (/^e20$/i.test(low)) return 'e20';
  if (/^e85$/i.test(low)) return 'e85';
  if (/^ron95_v$/i.test(low)) return 'ron95_v';
  if (/^ron95_iii$/i.test(low)) return 'ron95_iii';
  if (/^ron92_ii$/i.test(low)) return 'ron92_ii';
  if (/^ron96$/i.test(low)) return 'ron96';
  if (/^diesel_euro5$/i.test(low)) return 'diesel_euro5';
  if (/^diesel_euro2$/i.test(low)) return 'diesel_euro2';
  if (/^premium_diesel$/i.test(low) || /^diesel_premium$/i.test(low)) return 'premium_diesel';
  // Hong Kong.
  if (/^standard\s*petrol$/i.test(low)) return 'standard_petrol';
  if (/^premium\s*petrol$/i.test(low)) return 'premium_petrol';
  // Brunei standalone "gasoline" column.
  if (/^gasoline$/i.test(low)) return 'gasoline';
  if (/^gasoline_premium$/i.test(low)) return 'gasoline_premium';
  if (/^vpower_gasoline$/i.test(low)) return 'vpower_gasoline';
  if (/^vpower_diesel$/i.test(low)) return 'vpower_diesel';
  if (/^magna$/i.test(low)) return 'ron92';
  if (/\bdiesel\b/i.test(low)) return 'diesel';
  if (/\bpetrol\b/i.test(low) || /\bgasoline\b/i.test(low)) return 'ron92';
  // Generic RON columns.
  if (/^ron91$/i.test(low)) return 'ron91';
  if (/^ron92$/i.test(low)) return 'ron92';
  if (/^ron95$/i.test(low)) return 'ron95';
  if (/^ron97$/i.test(low)) return 'ron97';
  if (/^ron98$/i.test(low)) return 'ron98';
  return low.replace(/[^a-z0-9]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}

/** Keys that hold numeric fuel values (used by header-row auto-detection). */
const FUEL_KEYS_SET = new Set([
  'entry', 'regular', 'premium', 'premium_plus', 'diesel_plus',
  'ron91', 'ron90', 'ron92', 'ron95', 'ron96', 'ron97', 'ron98', 'diesel', 'gasoline', 'gasoline_premium',
  'vpower_gasoline', 'vpower_diesel',
  'pertalite', 'pertamax', 'pertamax_turbo', 'dexlite', 'pertamina_dex',
  'gasohol_91', 'gasohol_95', 'e20', 'e85', 'premium_diesel',
  'ron95_v', 'ron95_iii', 'ron92_ii', 'diesel_euro5', 'diesel_euro2',
  'standard_petrol', 'premium_petrol',
  'midgrade', 'ron90',
]);

function detectHeaderRowIndex(lineArrays) {
  let bestIdx = 0;
  let bestFuelCols = -1;
  for (let i = 0; i < Math.min(25, lineArrays.length); i++) {
    const cells = lineArrays[i];
    if (!cells || cells.length < 3) continue;
    const canon = cells.map(canonHeader);
    const hasDate = canon.includes('date');
    let fuelCols = 0;
    for (const k of canon) if (k && FUEL_KEYS_SET.has(k)) fuelCols++;
    if (hasDate && fuelCols >= 1 && fuelCols > bestFuelCols) {
      bestFuelCols = fuelCols;
      bestIdx = i;
    }
  }
  return bestFuelCols >= 0 ? bestIdx : 0;
}

function parseSheetCsv(text) {
  const rawLines = String(text || '').replace(/\r\n?/g, '\n').split('\n').filter((ln) => ln.length > 0);
  if (!rawLines.length) return [];
  const lineArrays = rawLines.map(splitCSVLine);
  const headerIdx = detectHeaderRowIndex(lineArrays);
  const rawHeaders = lineArrays[headerIdx] || [];
  const used = Object.create(null);
  const headers = rawHeaders.map((h, i) => {
    let key = canonHeader(h) || `col_${i}`;
    if (used[key]) {
      let n = 2;
      while (used[`${key}_${n}`]) n++;
      key = `${key}_${n}`;
    }
    used[key] = true;
    return key;
  });
  return lineArrays.slice(headerIdx + 1)
    .map((cells) => {
      const obj = {};
      headers.forEach((key, i) => { if (key) obj[key] = cells[i]; });
      return obj;
    })
    .filter((obj) => Object.values(obj).some((v) => v != null && String(v).trim() !== ''));
}

/** Parse a date cell to UTC ms (ISO `YYYY-MM-DD`, `M/D/Y` (or `D/M/Y` when the day is over 12), Sheets serial days, or `Date.parse` fallback). */
function parseRowDateMs(v) {
  if (v == null || v === '') return NaN;
  const s = String(v).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    if (n >= 35000 && n <= 65000) {
      return Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000;
    }
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3]);
  /* Slash dates are month-first (M/D/Y), the way Google Sheets writes them in
     an en-US workbook; Myanmar's tab is written that way. A first number over
     12 can only be a day, so D/M/Y still reads. Reading "05/11/2026" day-first
     put May's prices on 5 November and shuffled Myanmar's whole history. */
  const sl = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s|$)/);
  if (sl) {
    const a = +sl[1], b = +sl[2], y = +sl[3];
    const [m, d] = a > 12 ? [b, a] : [a, b];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return Date.UTC(y, m - 1, d);
  }
  const t = new Date(s).getTime();
  return Number.isFinite(t) ? t : NaN;
}

/** True when a row's `date` is at most `graceDays` ahead of UTC today (typo guard). */
function isRowDateWithinCutoff(dateVal, graceDays = 14) {
  const t = parseRowDateMs(dateVal);
  if (!Number.isFinite(t)) return false;
  const now = new Date();
  const cutoff = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + graceDays);
  return t <= cutoff;
}

function asNumCell(v) {
  if (v == null) return null;
  const s = String(v).replace(/[, ]/g, '').replace(/^[A-Z$]+\s?/i, '').trim();
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function normalizeSheetString(s) {
  return String(s == null ? '' : s)
    .replace(/^\ufeff/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * USA tab: standardized `entry` / `regular` / `premium` → internal keys before gal→L conversion.
 */
function normalizeUsaV1Rows(rows) {
  return (rows || []).map((r) => {
    if (!r || typeof r !== 'object') return r;
    const out = { ...r };
    const entry = asNumCell(out.entry);
    const regular = asNumCell(out.regular);
    const prem = asNumCell(out.premium);
    if (entry != null) out.ron92 = entry;
    if (regular != null) out.midgrade = regular;
    if (prem != null) out.premium = prem;
    delete out.entry;
    delete out.regular;
    return out;
  });
}

/** Canada tab: `entry` (or legacy `regular`) → `ron92`. */
function normalizeCanadaV1Rows(rows) {
  return (rows || []).map((r) => {
    if (!r || typeof r !== 'object') return r;
    const out = { ...r };
    const r92 = asNumCell(out.ron92 ?? out.entry ?? out.regular);
    if (r92 != null) out.ron92 = r92;
    delete out.entry;
    delete out.regular;
    return out;
  });
}

/** Australia tab: `regular` → `ron95`, `premium` → `ron98` (AUD/L, per state). */
function normalizeAustraliaV1Rows(rows) {
  return (rows || []).map((r) => {
    if (!r || typeof r !== 'object') return r;
    const out = { ...r };
    const r95 = asNumCell(out.ron95 ?? out.regular);
    const r98 = asNumCell(out.ron98 ?? out.premium);
    if (r95 != null) out.ron95 = r95;
    if (r98 != null) out.ron98 = r98;
    delete out.regular;
    delete out.premium;
    return out;
  });
}

/** New Zealand tab: `regular` → `ron95`, `premium` → `ron98` (NZD/L, per region). */
function normalizeNewZealandV1Rows(rows) {
  return normalizeAustraliaV1Rows(rows);
}


/** Forward-fill date + provider on SG/HK provider sheets. Fuel remap runs separately. */
function normalizeSingaporeHongKongProviderRows(rows) {
  if (!rows || !rows.length) return rows;
  let curDate = '';
  let curProvider = '';
  const filled = rows.map((r) => {
    const rawDate =
      r.date != null
        ? r.date
        : r.col_0 != null
          ? r.col_0
          : '';
    const d = rawDate != null ? String(rawDate).trim() : '';
    if (d) curDate = d;
    const p = r.provider != null ? String(r.provider).trim() : '';
    if (p) curProvider = p;
    return { ...r, date: curDate, provider: curProvider };
  });
  return filled.filter((r) => normalizeSheetString(r.date) && normalizeSheetString(r.provider));
}

function avg(nums) {
  const xs = nums.filter((n) => Number.isFinite(n));
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function roundTo(n, decimals) {
  if (!Number.isFinite(n)) return null;
  const m = Math.pow(10, decimals);
  return Math.round(n * m) / m;
}

/** Pick the numeric value of the first non-empty selector column on a row. */
function pickCell(row, selectors) {
  for (const k of selectors) {
    const v = asNumCell(row[k]);
    if (v != null) return v;
  }
  return null;
}

/**
 * Full-history country series for one canonical fuel key: per publish date, the
 * same aggregation `aggregateCountryRows` applies to the latest date (mean across
 * regions/providers, gallon→litre for the US). Returns ascending
 * `[[dateMs, value], …]`. Consumed by scripts/backtest-forecast.mjs so the
 * forecast model is fitted on exactly the series the public API reports.
 */
function historyCountrySeries(country, rows, canonKey) {
  const selectors = (country.map || {})[canonKey];
  if (!selectors || !selectors.length) return [];
  const byDate = new Map(); // dateMs -> number[]
  for (const r of rows || []) {
    if (!r || !r.date) continue;
    const t = parseRowDateMs(r.date);
    if (!Number.isFinite(t)) continue;
    const v = pickCell(r, selectors);
    if (v == null) continue;
    let arr = byDate.get(t);
    if (!arr) byDate.set(t, (arr = []));
    arr.push(v);
  }
  const out = [];
  for (const [t, nums] of byDate.entries()) {
    let v = avg(nums);
    if (v == null) continue;
    if (country.unit === 'gal') v = v / US_GALLON_LITERS;
    out.push([t, roundTo(v, 4)]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out;
}

/**
 * Build an aggregated `{ updated_at, prices }` snapshot for one country from already-parsed rows.
 * Rows must all be objects keyed by `canonHeader` (i.e. output of `parseSheetCsv`).
 */
function aggregateCountryRows(country, rows) {
  const valid = (rows || []).filter((r) => r && r.date && isRowDateWithinCutoff(r.date));
  if (!valid.length) return null;
  let latestMs = -Infinity;
  for (const r of valid) {
    const t = parseRowDateMs(r.date);
    if (Number.isFinite(t) && t > latestMs) latestMs = t;
  }
  if (!Number.isFinite(latestMs)) return null;
  const latestRows = valid.filter((r) => parseRowDateMs(r.date) === latestMs);
  if (!latestRows.length) return null;

  const map = country.map || {};
  const out = {};
  for (const key of Object.keys(map)) {
    const selectors = map[key];
    if (!selectors || !selectors.length) continue;
    const nums = latestRows.map((r) => pickCell(r, selectors)).filter((n) => n != null);
    let v = avg(nums);
    if (v == null) continue;
    if (country.unit === 'gal') v = v / US_GALLON_LITERS;
    out[key] = roundTo(v, 4);
  }
  if (!Object.keys(out).length) return null;
  const d = new Date(latestMs);
  const updated_at =
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  return { updated_at, prices: out };
}

/**
 * Normalize sheet CSV text into canonical rows for one country.
 * Shared by `snapshotFromSheetCsv` (latest only) and the static page builder (full history),
 * so both read prices through exactly one parsing path.
 */
function normalizedSheetRows(country, text) {
  const sheetGvizUrl = `https://docs.google.com/spreadsheets/gviz/tq?sheet=${encodeURIComponent(country.sheet)}`;
  let rows = parseSheetCsv(text);
  if (country.iso2 === 'SG' || country.iso2 === 'HK') {
    rows = normalizeSingaporeHongKongProviderRows(rows);
  }
  rows = applySheetFuelColumnRemap(rows, sheetGvizUrl, asNumCell);
  if (country.iso2 === 'US') {
    rows = normalizeUsaV1Rows(rows);
  }
  if (country.iso2 === 'CA') {
    rows = normalizeCanadaV1Rows(rows);
  }
  if (country.iso2 === 'AU') {
    rows = normalizeAustraliaV1Rows(rows);
  }
  if (country.iso2 === 'NZ') {
    rows = normalizeNewZealandV1Rows(rows);
  }
  return rows;
}

/** Build a snapshot from already-fetched sheet CSV text (KV bundle or `/api/sheet` body). */
function snapshotFromSheetCsv(country, text) {
  return aggregateCountryRows(country, normalizedSheetRows(country, text));
}

/**
 * Normalize a data.gov.my payload into canonical rows.
 * NOTE: the upstream payload is ordered newest-first; callers that need chronological
 * order must sort by `date` rather than rely on position.
 */
function normalizedMyRows(country, json) {
  const raw = Array.isArray(json)
    ? json
    : json && Array.isArray(json.data)
      ? json.data
      : json && Array.isArray(json.results)
        ? json.results
        : [];
  return raw
    .filter((r) => r && String(r.series_type || '').toLowerCase() === 'level')
    .map((r) => {
      const pen = r.diesel != null && Number.isFinite(+r.diesel) ? +r.diesel : null;
      const east =
        r.diesel_eastmsia != null && Number.isFinite(+r.diesel_eastmsia) ? +r.diesel_eastmsia : null;
      const out = {
        date: r.date,
        ron95: r.ron95,
        ron97: r.ron97,
        diesel: r.diesel,
        diesel_budi: r.diesel_budi,
        diesel_eastmsia: r.diesel_eastmsia,
      };
      if (pen != null) out.diesel_b7 = Math.round((pen + 0.2) * 100) / 100;
      if (east != null) out.diesel_eastmsia_b7 = Math.round((east + 0.2) * 100) / 100;
      return out;
    });
}

/** Build the Malaysia snapshot from an already-parsed data.gov.my payload. */
function snapshotFromMyJson(country, json) {
  return aggregateCountryRows(country, normalizedMyRows(country, json));
}

/**
 * Fetch one country's latest snapshot via the same-origin proxies (`/api/sheet`, `/api/my-fuel`).
 * Returns `null` (with `_error` set on the country object) if the upstream is unavailable.
 */
async function fetchCountrySnapshot(country, originUrl) {
  try {
    if (country.source === 'my-fuel') {
      const url = new URL('/api/my-fuel', originUrl).toString();
      const res = await fetch(url, { headers: { accept: 'application/json' } });
      if (!res.ok) return null;
      const json = await res.json();
      return snapshotFromMyJson(country, json);
    }
    if (country.source === 'sheet') {
      const url = new URL(`/api/sheet?sheet=${encodeURIComponent(country.sheet)}`, originUrl).toString();
      const res = await fetch(url, { headers: { accept: 'text/csv' } });
      if (!res.ok) return null;
      const text = await res.text();
      return snapshotFromSheetCsv(country, text);
    }
  } catch (_) {
    return null;
  }
  return null;
}

/** Build the public country record (no internal sheet/source metadata). */
function publicCountryRecord(country, snapshot) {
  const base = {
    country: country.name,
    country_code: country.iso2,
    currency: country.currency,
  };
  if (snapshot && snapshot.prices) base.prices = snapshot.prices;
  if (snapshot && snapshot.updated_at) base.updated_at = snapshot.updated_at;
  return base;
}

/** ISO date (UTC) for the dataset-level `updated_at` — latest of all per-country dates. */
function latestUpdatedAt(items) {
  let best = '';
  for (const it of items) {
    if (it && it.updated_at && it.updated_at > best) best = it.updated_at;
  }
  if (best) return best;
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

export {
  COUNTRIES,
  COUNTRIES_BY_ISO2,
  PER_REGION_KEY_BY_COUNTRY,
  corsHeaders,
  jsonResponse,
  preflightResponse,
  /* Re-exported from `csv-line.js` (it used to be defined here) so existing
     importers are unaffected; `parseSheetCsv` canonicalises fuel headers and is
     the wrong tool for any sheet that is not a fuel tab. */
  splitCSVLine,
  parseSheetCsv,
  parseRowDateMs,
  isRowDateWithinCutoff,
  aggregateCountryRows,
  historyCountrySeries,
  normalizedSheetRows,
  normalizedMyRows,
  fetchCountrySnapshot,
  snapshotFromSheetCsv,
  snapshotFromMyJson,
  publicCountryRecord,
  latestUpdatedAt,
};
