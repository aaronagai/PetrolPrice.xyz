/**
 * Pure compare math — no DOM, no home cache.
 *
 * Data flow:
 *   resolvePrice(loc) → side input
 *   compareEngine({ sideA, sideB, tankLiters }) → savings + freshness
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PpxCompareEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MS_PER_DAY = 86400000;

  /** @param {number|string} countryId @param {string} [regionTag] empty = national */
  function encodePriceLocationId(countryId, regionTag) {
    const cid = +countryId;
    if (!Number.isFinite(cid)) return '';
    const tag = String(regionTag || '').trim();
    return cid + '|' + (tag || 'national');
  }

  /** @returns {{ countryId: number, regionTag: string } | null} */
  function parsePriceLocationId(id) {
    if (id == null) return null;
    const s = String(id).trim();
    if (!s) return null;
    const pipe = s.indexOf('|');
    if (pipe < 0) return null;
    const countryId = +s.slice(0, pipe);
    if (!Number.isFinite(countryId)) return null;
    let regionTag = s.slice(pipe + 1);
    if (regionTag === 'national') regionTag = '';
    return { countryId, regionTag };
  }

  /** fresh ≤7d, warn 8–14d, stale >14d, dead = no date */
  function freshnessBand(updatedMs, nowMs) {
    if (!Number.isFinite(updatedMs)) return 'dead';
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const days = (now - updatedMs) / MS_PER_DAY;
    if (days < 0) return 'fresh';
    if (days <= 7) return 'fresh';
    if (days <= 14) return 'warn';
    return 'stale';
  }

  function daysSince(updatedMs, nowMs) {
    if (!Number.isFinite(updatedMs)) return null;
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    return Math.max(0, Math.floor((now - updatedMs) / MS_PER_DAY));
  }

  /**
   * @param {{ sideA?: object, sideB?: object, tankLiters?: number, nowMs?: number }} input
   * side objects: { comparable, reason, pricePerLUsd, pricePerLNative, label, countryName }
   */
  function compareEngine(input) {
    const tankLiters = Math.max(0, +input.tankLiters || 0);
    const sideA = input.sideA || {};
    const sideB = input.sideB || {};
    const nowMs = input.nowMs;

    const enrichedA = enrichSide(sideA, nowMs);
    const enrichedB = enrichSide(sideB, nowMs);

    const result = {
      comparable: false,
      headline: '',
      subheadline: '',
      cheaperSide: null,
      savingsNative: null,
      savingsUsd: null,
      tankLiters,
      sideA: enrichedA,
      sideB: enrichedB,
    };

    if (!sideA.comparable) {
      result.subheadline = sideA.reason || 'Side A is not comparable';
      return result;
    }
    if (!sideB.comparable) {
      result.subheadline = sideB.reason || 'Side B is not comparable';
      return result;
    }

    const usdA = sideA.pricePerLUsd;
    const usdB = sideB.pricePerLUsd;
    if (usdA == null || !Number.isFinite(usdA) || usdB == null || !Number.isFinite(usdB)) {
      result.subheadline = 'Pick two markets with prices for the selected fuel type.';
      return result;
    }

    if (tankLiters <= 0) {
      result.subheadline = 'Enter a tank size to see savings.';
      return result;
    }

    result.comparable = true;
    const tankUsdA = usdA * tankLiters;
    const tankUsdB = usdB * tankLiters;
    const diffUsd = Math.abs(tankUsdA - tankUsdB);
    result.savingsUsd = diffUsd > 0.0001 ? diffUsd : 0;

    const nativeA = sideA.pricePerLNative;
    const nativeB = sideB.pricePerLNative;

    if (tankUsdA + 1e-9 < tankUsdB) {
      result.cheaperSide = 'A';
      if (nativeA != null && nativeB != null && Number.isFinite(nativeA) && Number.isFinite(nativeB)) {
        result.savingsNative = (nativeB - nativeA) * tankLiters;
      }
      result.headline = buildHeadline('A', sideA, sideB, result.savingsNative, tankLiters);
    } else if (tankUsdB + 1e-9 < tankUsdA) {
      result.cheaperSide = 'B';
      if (nativeA != null && nativeB != null && Number.isFinite(nativeA) && Number.isFinite(nativeB)) {
        result.savingsNative = (nativeA - nativeB) * tankLiters;
      }
      result.headline = buildHeadline('B', sideB, sideA, result.savingsNative, tankLiters);
    } else {
      result.headline = 'Same tank cost at both locations';
    }

    return result;
  }

  function enrichSide(side, nowMs) {
    return Object.assign({}, side, {
      freshness: freshnessBand(side.updatedMs, nowMs),
      daysSince: daysSince(side.updatedMs, nowMs),
    });
  }

  function buildHeadline(cheaperKey, cheaperSide, otherSide, savingsNative, tankLiters) {
    const cheaperName = cheaperSide.countryName || cheaperSide.label || 'here';
    const otherName = otherSide.countryName || otherSide.label || 'there';
    if (savingsNative != null && Number.isFinite(savingsNative) && savingsNative > 0.05) {
      return (
        'Save ~' +
        formatRoughAmount(savingsNative) +
        ' filling in ' +
        cheaperName +
        ' vs ' +
        otherName
      );
    }
    return 'Cheaper to fill in ' + cheaperName + ' vs ' + otherName + ' (' + tankLiters + ' L)';
  }

  function formatRoughAmount(n) {
    const v = Math.abs(+n);
    if (!Number.isFinite(v)) return '—';
    if (v >= 100) return String(Math.round(v));
    if (v >= 10) return v.toFixed(1);
    return v.toFixed(2);
  }

  /**
   * Market deep-link token: `{locationId}` or `{locationId}~{fuel}`.
   * Location ids use `{countryId}|{regionTag}`; `~` separates optional per-market fuel.
   */
  function parseMarketToken(raw) {
    const s = raw != null ? String(raw).trim() : '';
    if (!s) return null;
    const tilde = s.indexOf('~');
    if (tilde >= 0) {
      const locationId = s.slice(0, tilde).trim();
      const fuel = s.slice(tilde + 1).trim();
      if (!parsePriceLocationId(locationId)) return null;
      return { locationId, fuel: fuel || null };
    }
    if (!parsePriceLocationId(s)) return null;
    return { locationId: s, fuel: null };
  }

  function formatMarketToken(entry, globalFuel) {
    const locationId =
      entry && typeof entry === 'object' && entry.locationId != null
        ? String(entry.locationId).trim()
        : entry != null
          ? String(entry).trim()
          : '';
    if (!locationId || !parsePriceLocationId(locationId)) return '';
    const fuel =
      entry && typeof entry === 'object' && entry.fuel != null && entry.fuel !== ''
        ? String(entry.fuel).trim()
        : globalFuel != null && globalFuel !== ''
          ? String(globalFuel).trim()
          : '';
    if (!fuel) return locationId;
    if (globalFuel != null && globalFuel !== '' && fuel === String(globalFuel).trim()) return locationId;
    return locationId + '~' + fuel;
  }

  /** @returns {{ locationId: string, fuel: string|null }[]} deduped by locationId, capped at max */
  function normalizeMarketEntries(list, globalFuel, max) {
    const MAX = max != null && max > 0 ? max : 20;
    const seen = new Set();
    const out = [];
    (list || []).forEach(function (raw) {
      let parsed;
      if (raw && typeof raw === 'object' && raw.locationId) {
        parsed = {
          locationId: String(raw.locationId).trim(),
          fuel: raw.fuel != null && raw.fuel !== '' ? String(raw.fuel).trim() : null,
        };
      } else {
        parsed = parseMarketToken(raw);
      }
      if (!parsed || !parsed.locationId || !parsePriceLocationId(parsed.locationId)) return;
      if (seen.has(parsed.locationId)) return;
      seen.add(parsed.locationId);
      out.push({
        locationId: parsed.locationId,
        fuel: parsed.fuel || (globalFuel != null && globalFuel !== '' ? String(globalFuel).trim() : null),
      });
    });
    if (out.length > MAX) out.length = MAX;
    return out;
  }

  /** Deep links: compare/B/C use `{countryId}|{regionTag}` (e.g. 458|national). Side A only fills B via domestic contrast. */
  /** @param {{ compare?: string, B?: string, C?: string, m?: string, fuel?: string, liters?: string }} params */
  function parseCompareQuery(params) {
    const out = { sideA: null, sideB: null, sideC: null, markets: [], fuel: null, liters: null, valid: false };
    if (!params || typeof params !== 'object') return out;

    const MAX_MARKETS = 20;
    const fuel = params.fuel != null ? String(params.fuel).trim() : '';
    if (fuel) out.fuel = fuel;

    function sideLocationId(raw) {
      const parsed = parseMarketToken(raw);
      return parsed ? parsed.locationId : null;
    }

    const legacyTokens = [];
    const a = params.compare != null ? String(params.compare).trim() : '';
    const b = params.B != null ? String(params.B).trim() : '';
    const c = params.C != null ? String(params.C).trim() : '';
    if (a) {
      legacyTokens.push(a);
      out.sideA = sideLocationId(a);
    }
    if (b) {
      legacyTokens.push(b);
      out.sideB = sideLocationId(b);
    }
    if (c) {
      legacyTokens.push(c);
      out.sideC = sideLocationId(c);
    }

    // New format: `m=...` (comma-separated tokens). Caps at 20 and dedupes by locationId.
    const mRaw = params.m != null ? String(params.m).trim() : '';
    const mTokens = mRaw
      ? mRaw
          .split(',')
          .map(function (s) {
            return String(s || '').trim();
          })
          .filter(Boolean)
      : [];

    const sourceTokens = mTokens.length ? mTokens : legacyTokens;
    out.markets = normalizeMarketEntries(sourceTokens, out.fuel || null, MAX_MARKETS);
    if (out.markets.length) {
      out.sideA = out.markets[0] ? out.markets[0].locationId : null;
      out.sideB = out.markets[1] ? out.markets[1].locationId : null;
      out.sideC = out.markets[2] ? out.markets[2].locationId : null;
    }

    const liters = params.liters != null ? +params.liters : NaN;
    if (Number.isFinite(liters) && liters > 0) out.liters = liters;
    out.valid = out.markets.length > 0 || !!(out.sideA || out.sideB || out.sideC);
    return out;
  }

  function buildCompareQuery(state) {
    const q = new URLSearchParams();
    const MAX_MARKETS = 20;
    const globalFuel = state.fuel != null && state.fuel !== '' ? String(state.fuel).trim() : '';
    const rawMarkets =
      Array.isArray(state.markets) && state.markets.length
        ? state.markets
        : [state.sideA, state.sideB, state.sideC].filter(Boolean);
    const entries = normalizeMarketEntries(rawMarkets, globalFuel || null, MAX_MARKETS);

    const resolvedFuels = entries.map(function (e) {
      return e.fuel || globalFuel || '';
    });
    const nonEmptyFuels = resolvedFuels.filter(Boolean);
    const unifiedFuel =
      nonEmptyFuels.length && nonEmptyFuels.every(function (f) {
        return f === nonEmptyFuels[0];
      })
        ? nonEmptyFuels[0]
        : null;

    const tokens = entries
      .map(function (e, i) {
        const fuel = resolvedFuels[i] || '';
        if (unifiedFuel && fuel === unifiedFuel) return e.locationId;
        return formatMarketToken({ locationId: e.locationId, fuel: fuel });
      })
      .filter(Boolean);

    // For ≤3 markets keep legacy query keys for backwards compatibility.
    // For ≥4, use `m=` so URLs stay short-ish and scalable.
    if (tokens.length >= 4) {
      q.set('m', tokens.join(','));
    } else {
      if (tokens[0]) q.set('compare', tokens[0]);
      if (tokens[1]) q.set('B', tokens[1]);
      if (tokens[2]) q.set('C', tokens[2]);
    }
    if (unifiedFuel) q.set('fuel', unifiedFuel);
    if (state.liters != null && Number.isFinite(+state.liters)) q.set('liters', String(Math.round(+state.liters)));
    const s = q.toString();
    return s ? '?' + s : '';
  }

  return {
    encodePriceLocationId,
    parsePriceLocationId,
    parseMarketToken,
    formatMarketToken,
    normalizeMarketEntries,
    freshnessBand,
    daysSince,
    compareEngine,
    parseCompareQuery,
    buildCompareQuery,
    MS_PER_DAY,
  };
});
