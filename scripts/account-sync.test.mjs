/**
 * Unit checks for dashboard account state sync — chiefly `mergeState`, the one
 * function here that can silently destroy a user's fuel log.
 * Run: node scripts/account-sync.test.mjs
 */
import assert from 'node:assert/strict';
import {
  isSyncedKey,
  mergeState,
  readLocalState,
  writeLocalState,
  stateEquals,
} from '../assets/app-account-sync.mjs';

/* ---------- which keys travel ---------- */

for (const key of ['ppx:cars', 'ppx:fills', 'ppx:tank', 'app_home_country', 'app_highlight_usd', 'terminal_my_region']) {
  assert.equal(isSyncedKey(key), true, `expected synced: ${key}`);
}

// Auth tokens and sync bookkeeping stay on the device. Uploading a session
// token to a row other devices read would be handing out the account.
assert.equal(isSyncedKey('sb-qaqpfltcohryfprcqhyq-auth-token'), false);
assert.equal(isSyncedKey('ppx:sync:version'), false);
assert.equal(isSyncedKey('unrelated_key'), false);

// Device-scoped flags match a synced prefix but describe the device, not the
// person. Syncing the install-prompt dismissal would suppress that prompt on a
// device that never showed it. Caught live on staging, not by reading the code.
assert.equal(isSyncedKey('ppx:a2hs-ios-dismissed'), false);
assert.equal(isSyncedKey('ppx:a2hs-android-dismissed'), false);
assert.equal(isSyncedKey('ppx:install-banner-seen'), false);
// …but a real preference sharing the prefix still travels.
assert.equal(isSyncedKey('ppx:currency'), true);
assert.equal(isSyncedKey('ppx:carByCountry'), true);
assert.equal(isSyncedKey(''), false);
assert.equal(isSyncedKey(null), false);

/* ---------- the sign-in merge ---------- */

const OLD = '2026-07-20T10:00:00.000Z';
const NEW = '2026-07-22T10:00:00.000Z';

// The case the whole design exists for: real data on both sides.
{
  const local = {
    updatedAt: OLD,
    state: {
      'ppx:cars': [{ id: 'c1', name: 'Civic' }],
      'ppx:fills': { c1: [{ id: 'f1', litres: 40 }, { id: 'f2', litres: 35 }] },
      'ppx:currency': 'MYR',
    },
  };
  const remote = {
    updatedAt: NEW,
    state: {
      'ppx:cars': [{ id: 'c2', name: 'Vios' }],
      'ppx:fills': { c1: [{ id: 'f3', litres: 30 }], c2: [{ id: 'f4', litres: 45 }] },
      'ppx:currency': 'SGD',
    },
  };
  const merged = mergeState(local, remote);

  // Not one hand-entered record may go missing.
  assert.deepEqual(merged['ppx:cars'].map((c) => c.id), ['c1', 'c2']);
  assert.deepEqual(merged['ppx:fills'].c1.map((f) => f.id), ['f1', 'f2', 'f3']);
  assert.deepEqual(merged['ppx:fills'].c2.map((f) => f.id), ['f4']);
  // A preference is cheap to re-set, so the newer side simply wins.
  assert.equal(merged['ppx:currency'], 'SGD');
}

// Same id on both sides → the newer side's copy survives.
{
  const merged = mergeState(
    { updatedAt: OLD, state: { 'ppx:cars': [{ id: 'c1', name: 'Old name' }] } },
    { updatedAt: NEW, state: { 'ppx:cars': [{ id: 'c1', name: 'New name' }] } },
  );
  assert.equal(merged['ppx:cars'].length, 1, 'a shared id must not duplicate');
  assert.equal(merged['ppx:cars'][0].name, 'New name');
}

// …and when local is the newer side, local's copy survives.
{
  const merged = mergeState(
    { updatedAt: NEW, state: { 'ppx:cars': [{ id: 'c1', name: 'Local name' }], 'ppx:tank': 45 } },
    { updatedAt: OLD, state: { 'ppx:cars': [{ id: 'c1', name: 'Remote name' }], 'ppx:tank': 50 } },
  );
  assert.equal(merged['ppx:cars'][0].name, 'Local name');
  assert.equal(merged['ppx:tank'], 45);
}

// Signing in on a fresh device must pull, not push emptiness over real data.
{
  const merged = mergeState(
    { updatedAt: null, state: {} },
    { updatedAt: NEW, state: { 'ppx:fills': { c1: [{ id: 'f1' }] }, 'ppx:currency': 'EUR' } },
  );
  assert.deepEqual(merged['ppx:fills'].c1.map((f) => f.id), ['f1']);
  assert.equal(merged['ppx:currency'], 'EUR');
}

// First sign-in ever: nothing on the server, everything local must go up.
{
  const merged = mergeState(
    { updatedAt: NEW, state: { 'ppx:cars': [{ id: 'c1' }], 'app_home_country': 'MY' } },
    { updatedAt: null, state: {} },
  );
  assert.deepEqual(merged['ppx:cars'].map((c) => c.id), ['c1']);
  assert.equal(merged['app_home_country'], 'MY');
}

// A record with no id is kept rather than dropped — data beats tidiness.
{
  const merged = mergeState(
    { updatedAt: NEW, state: { 'ppx:cars': [{ name: 'no id' }] } },
    { updatedAt: OLD, state: { 'ppx:cars': [{ id: 'c1' }] } },
  );
  assert.equal(merged['ppx:cars'].length, 2);
}

// Values arriving as JSON strings (localStorage's native shape) merge the same.
{
  const merged = mergeState(
    { updatedAt: OLD, state: { 'ppx:cars': JSON.stringify([{ id: 'c1' }]) } },
    { updatedAt: NEW, state: { 'ppx:cars': JSON.stringify([{ id: 'c2' }]) } },
  );
  assert.deepEqual(merged['ppx:cars'].map((c) => c.id), ['c1', 'c2']);
}

// Unsynced keys must not survive a merge from either direction.
{
  const merged = mergeState(
    { updatedAt: NEW, state: { 'sb-x-auth-token': 'secret', 'ppx:tank': 40 } },
    { updatedAt: OLD, state: { unrelated_key: 'x' } },
  );
  assert.deepEqual(Object.keys(merged), ['ppx:tank']);
}

/* ---------- localStorage adapters ---------- */

/** Minimal Storage stand-in — enough of the shape that the real one is exercised. */
function fakeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    get length() {
      return map.size;
    },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _dump: () => Object.fromEntries(map),
  };
}

{
  const store = fakeStorage({
    'ppx:tank': '45',
    'ppx:cars': '[{"id":"c1"}]',
    'sb-ref-auth-token': 'secret',
    other: 'x',
  });
  const read = readLocalState(store);
  assert.deepEqual(Object.keys(read).sort(), ['ppx:cars', 'ppx:tank']);
  assert.deepEqual(read['ppx:cars'], [{ id: 'c1' }]);
}

// Writing back only touches keys that actually differ, so an incoming sync does
// not fire a storage-event storm at the rest of the app.
{
  const store = fakeStorage({ 'ppx:tank': '45', 'ppx:currency': 'MYR' });
  const changed = writeLocalState(store, { 'ppx:tank': 45, 'ppx:currency': 'SGD' });
  assert.deepEqual(changed, ['ppx:currency']);
  // Strings go back raw. The app stores `ppx:currency` as `MYR`, not `"MYR"` —
  // JSON-encoding it on the way back would corrupt the app's own format.
  assert.equal(store.getItem('ppx:currency'), 'SGD');
}

// Round-tripping through read → write must be a no-op, or every sync would
// rewrite every key and look like a change to the rest of the app.
{
  const seed = {
    'ppx:tank': '45',
    'ppx:currency': 'MYR',
    'ppx:cars': '[{"id":"c1","name":"Civic"}]',
    'app_home_countries': '["MY","SG"]',
    'app_highlight_usd': 'true',
  };
  const store = fakeStorage({ ...seed });
  assert.deepEqual(writeLocalState(store, readLocalState(store)), [], 'read→write must not churn');
  assert.deepEqual(store._dump(), seed);
}

// Applying a full snapshot must delete synced keys the snapshot does not carry.
// Without this a key deleted on another device survives here and gets pushed
// straight back up on the next poll — deletions would never converge.
{
  const store = fakeStorage({ 'ppx:tank': '45', 'ppx:cars': '[{"id":"c1"}]', other: 'keep me' });
  const changed = writeLocalState(store, { 'ppx:tank': 45 }, { prune: true });
  assert.deepEqual(changed, ['ppx:cars']);
  assert.equal(store.getItem('ppx:cars'), null);
  assert.equal(store.getItem('ppx:tank'), '45');
  // Pruning is scoped to synced keys — unrelated app storage is not ours to bin.
  assert.equal(store.getItem('other'), 'keep me');
}

// …and without prune, the default stays additive.
{
  const store = fakeStorage({ 'ppx:tank': '45', 'ppx:cars': '[{"id":"c1"}]' });
  assert.deepEqual(writeLocalState(store, { 'ppx:tank': 45 }), []);
  assert.equal(store.getItem('ppx:cars'), '[{"id":"c1"}]');
}

// A storage that throws (private mode, quota) must not take the whole sync down.
{
  const hostile = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceeded');
    },
    removeItem: () => {},
    length: 0,
    key: () => null,
  };
  assert.deepEqual(writeLocalState(hostile, { 'ppx:tank': 45 }), []);
}

assert.equal(stateEquals({ 'ppx:tank': 45 }, { 'ppx:tank': 45 }), true);
assert.equal(stateEquals({ 'ppx:tank': 45 }, { 'ppx:tank': 50 }), false);
assert.equal(stateEquals({ 'ppx:tank': 45 }, { 'ppx:tank': 45, 'ppx:currency': 'MYR' }), false);
// An unsynced key is invisible to the comparison, so it cannot cause a push loop.
assert.equal(stateEquals({ 'ppx:tank': 45 }, { 'ppx:tank': 45, other: 'x' }), true);

console.log('account-sync: all checks passed');
