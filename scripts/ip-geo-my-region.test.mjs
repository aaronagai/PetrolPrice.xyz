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
  malaysiaElectricityRegionFromLngLat,
  malaysiaElectricityRegionFromAdminRegion,
  malaysiaElectricityRegionFromCity,
  resolveMalaysiaElectricityRegion,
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

assert.equal(malaysiaElectricityRegionFromLngLat(101.69, 3.14), 'Semenanjung'); // KL
assert.equal(malaysiaElectricityRegionFromLngLat(110.35, 1.55), 'Sarawak'); // Kuching
assert.equal(malaysiaElectricityRegionFromLngLat(116.07, 5.98), 'Sabah'); // Kota Kinabalu
assert.equal(malaysiaElectricityRegionFromLngLat(115.25, 5.28), 'Sabah'); // Labuan (SESB)
assert.equal(malaysiaElectricityRegionFromLngLat(106.5, 4.0), null);

assert.equal(malaysiaElectricityRegionFromAdminRegion('14'), 'Semenanjung');
assert.equal(malaysiaElectricityRegionFromAdminRegion('MY-12'), 'Sabah');
assert.equal(malaysiaElectricityRegionFromAdminRegion('13'), 'Sarawak');
assert.equal(malaysiaElectricityRegionFromAdminRegion('15'), 'Sabah');

assert.equal(malaysiaElectricityRegionFromCity('Kuala Lumpur'), 'Semenanjung');
assert.equal(malaysiaElectricityRegionFromCity('Kuching'), 'Sarawak');
assert.equal(malaysiaElectricityRegionFromCity('Kota Kinabalu'), 'Sabah');

assert.equal(
  resolveMalaysiaElectricityRegion({ lat: 3.14, lon: 101.69, region: '', city: '' }),
  'Semenanjung',
);
assert.equal(
  resolveMalaysiaElectricityRegion({ lat: NaN, lon: NaN, region: '13', city: '' }),
  'Sarawak',
);
assert.equal(
  resolveMalaysiaElectricityRegion({ lat: NaN, lon: NaN, region: '', city: 'Kota Kinabalu' }),
  'Sabah',
);

console.log('ip-geo-my-region.test.mjs: ok');
