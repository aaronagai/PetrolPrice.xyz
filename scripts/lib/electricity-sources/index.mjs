/**
 * Registry of automated home-electricity sources.
 *
 * Order is precedence: the first adapter to return a market wins it. Curated
 * entries in data/home-electricity-rates.json outrank all of them — a hand-read
 * national tariff beats a cross-country statistical average for the one thing
 * this number is for, which is what the next kWh costs.
 *
 * An adapter is:
 *   { id, label, reviewDays, async fetchRates() → { rows, note? } }
 *
 * and each row is a rate record without its currency — currency is resolved
 * centrally against our own bundle so the label matches what we print elsewhere.
 *
 * Adding a source is adding a file here. That is the whole point of the split:
 * global coverage arrives one official feed at a time, and no feed can break
 * another. An adapter that throws is reported and skipped, never fatal.
 */

import eurostat from './eurostat.mjs';
import eia from './eia.mjs';

export const SOURCES = [eurostat, eia];
