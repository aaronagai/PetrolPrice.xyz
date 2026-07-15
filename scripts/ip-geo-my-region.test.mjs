/**
 * Unit checks for Malaysia West/East IP geo helpers.
 * Run: node scripts/ip-geo-my-region.test.mjs
 */
import assert from 'node:assert/strict';
import {
  malaysiaRegionFromLngLatStrict,
  malaysiaRegionFromAdminRegion,
  malaysiaRegionFromCity,
  resolveMalaysiaRegion,
  resolveCountryCode,
} from '../api/_lib/ip-geo.js';

// Clear Peninsular
assert.equal(malaysiaRegionFromLngLatStrict(100.3, 5.4), 'Semenanjung'); // Penang
assert.equal(malaysiaRegionFromLngLatStrict(101.69, 3.14), 'Semenanjung'); // KL
assert.equal(malaysiaRegionFromLngLatStrict(103.76, 1.49), 'Semenanjung'); // Johor Bahru

// Clear East (incl. Labuan)
assert.equal(malaysiaRegionFromLngLatStrict(110.35, 1.55), 'SabahSarawak'); // Kuching
assert.equal(malaysiaRegionFromLngLatStrict(116.07, 5.98), 'SabahSarawak'); // Kota Kinabalu
assert.equal(malaysiaRegionFromLngLatStrict(115.25, 5.28), 'SabahSarawak'); // Labuan

// Ambiguous gap → null (Near You keeps both)
assert.equal(malaysiaRegionFromLngLatStrict(106.5, 4.0), null);
assert.equal(malaysiaRegionFromLngLatStrict(NaN, 3), null);

assert.equal(malaysiaRegionFromAdminRegion('14'), 'Semenanjung');
assert.equal(malaysiaRegionFromAdminRegion('MY-12'), 'SabahSarawak');
assert.equal(malaysiaRegionFromAdminRegion('15'), 'SabahSarawak');
assert.equal(malaysiaRegionFromAdminRegion('SBH'), 'SabahSarawak');

assert.equal(malaysiaRegionFromCity('Kuching'), 'SabahSarawak');
assert.equal(malaysiaRegionFromCity('Johor Bahru'), 'Semenanjung');

assert.equal(
  resolveMalaysiaRegion({ lat: 3.14, lon: 101.69, region: '', city: '' }),
  'Semenanjung',
);
assert.equal(
  resolveMalaysiaRegion({ lat: NaN, lon: NaN, region: '13', city: '' }),
  'SabahSarawak',
);
assert.equal(
  resolveMalaysiaRegion({ lat: NaN, lon: NaN, region: '', city: '' }),
  null,
);

assert.equal(
  resolveCountryCode({
    vercelCountry: 'SG',
    cfCountry: 'MY',
    region: '',
    city: '',
    lat: NaN,
    lon: NaN,
  }),
  'MY',
);

console.log('ip-geo-my-region.test.mjs: ok');
