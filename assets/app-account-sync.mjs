/**
 * Pure state-sync logic for the dashboard account. No DOM, no network, no
 * localStorage — so `scripts/account-sync.test.mjs` can exercise the one part
 * of this feature that can silently destroy a user's data.
 *
 * What syncs: everything the app keeps per-user in localStorage — the garage,
 * the fuel log, pinned markets, home countries, display preferences. Chosen by
 * key prefix so a new preference is synced the day it is added, rather than the
 * day someone remembers to add it to a list.
 *
 * The hard case is sign-in. A user has been using the app signed out on a
 * laptop, signs in on a phone that already has its own history, and both sides
 * hold real data. `mergeState` is what runs at that moment.
 *
 * Merge rules, in order of how much damage getting them wrong would do:
 *
 *   1. **Hand-entered records are unioned, never replaced.** Fill-ups and
 *      vehicles carry stable ids; the merged set is every id from both sides.
 *      Losing a fill-up someone typed at a pump is unrecoverable, so a
 *      resurrected record is the better failure — you can delete it again.
 *   2. **Same id on both sides** takes the newer side's copy, by `updatedAt`.
 *   3. **Everything else is a preference** — currency, sort order, pins. The
 *      newer side wins outright. These are cheap to re-set.
 *
 * The union is deliberately scoped to sign-in. In steady state a device pushes
 * whole snapshots and pulls when the server's version is ahead, so deleting a
 * car on one device propagates normally. The known cost: a delete made on a
 * device that never syncs again can reappear when an older device merges. That
 * is the trade in rule 1, made on purpose.
 */

/** localStorage key prefixes that belong to the user, not the device. */
export const SYNCED_PREFIXES = ['ppx:', 'app_home_', 'app_highlight_usd', 'terminal_'];

/**
 * Keys that must never leave the device. `ppx-auth` is the Supabase session
 * itself — uploading it to a row every other device reads would be handing out
 * the account. Listed explicitly rather than relying on it missing the `ppx:`
 * prefix by one character.
 */
const NEVER_SYNC = /^sb-|auth-token|^ppx-auth|^ppx:sync/;

/**
 * Keys that match a synced prefix but describe *this device*, not the person.
 *
 * `ppx:a2hs-ios-dismissed` records that the "Add to Home Screen" prompt was
 * dismissed here. Syncing it means dismissing the prompt on a phone also
 * suppresses it on a laptop that never offered it — a preference silently set
 * on a device the user was not using. Anything of that shape belongs here.
 */
const DEVICE_LOCAL = /a2hs|dismissed$|-seen$|^ppx:pwa|^ppx:install/;

export function isSyncedKey(key) {
  if (typeof key !== 'string' || !key) return false;
  if (NEVER_SYNC.test(key)) return false;
  if (DEVICE_LOCAL.test(key)) return false;
  return SYNCED_PREFIXES.some((p) => key.startsWith(p));
}

/** Collections merged by record id rather than replaced wholesale. */
const ID_COLLECTIONS = {
  /** `ppx:cars` is a flat array of `{ id, … }`. */
  'ppx:cars': 'array',
  /** `ppx:fills` is `{ [carId]: [{ id, … }] }` — a map of arrays. */
  'ppx:fills': 'map-of-arrays',
};

function parse(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/**
 * Union two arrays of `{ id }` records. `preferB` decides which copy of a
 * shared id survives; order follows A, then B's newcomers, so a merge does not
 * reshuffle a list the user has already seen.
 */
function unionById(a, b, preferB) {
  const listA = Array.isArray(a) ? a : [];
  const listB = Array.isArray(b) ? b : [];
  const out = [];
  const seen = new Map();

  for (const rec of listA.concat(listB)) {
    if (!rec || typeof rec !== 'object') continue;
    const id = rec.id == null ? null : String(rec.id);
    if (!id) {
      // No id to merge on — keep it rather than drop somebody's data.
      out.push(rec);
      continue;
    }
    if (!seen.has(id)) {
      seen.set(id, out.length);
      out.push(rec);
    } else if (preferB && listB.includes(rec)) {
      out[seen.get(id)] = rec;
    }
  }
  return out;
}

function mergeMapOfArrays(a, b, preferB) {
  const mapA = a && typeof a === 'object' && !Array.isArray(a) ? a : {};
  const mapB = b && typeof b === 'object' && !Array.isArray(b) ? b : {};
  const out = {};
  for (const key of new Set([...Object.keys(mapA), ...Object.keys(mapB)])) {
    out[key] = unionById(mapA[key], mapB[key], preferB);
  }
  return out;
}

/**
 * Merge two state snapshots into one.
 *
 * @param {{ state: object, updatedAt?: string }} local
 * @param {{ state: object, updatedAt?: string }} remote
 * @returns {object} merged state map
 */
export function mergeState(local, remote) {
  const localState = (local && local.state) || {};
  const remoteState = (remote && remote.state) || {};
  const localAt = Date.parse((local && local.updatedAt) || '') || 0;
  const remoteAt = Date.parse((remote && remote.updatedAt) || '') || 0;
  // Ties go to remote: another device wrote it, this one may just be stale.
  const remoteIsNewer = remoteAt >= localAt;

  const out = {};
  for (const key of new Set([...Object.keys(localState), ...Object.keys(remoteState)])) {
    if (!isSyncedKey(key)) continue;

    const kind = ID_COLLECTIONS[key];
    const lv = parse(localState[key]);
    const rv = parse(remoteState[key]);

    if (kind === 'array') {
      out[key] = unionById(lv, rv, remoteIsNewer);
    } else if (kind === 'map-of-arrays') {
      out[key] = mergeMapOfArrays(lv, rv, remoteIsNewer);
    } else if (!(key in remoteState)) {
      out[key] = lv;
    } else if (!(key in localState)) {
      out[key] = rv;
    } else {
      out[key] = remoteIsNewer ? rv : lv;
    }
  }
  return out;
}

/**
 * Read every synced key out of a `Storage`-shaped object.
 * Values are kept as their parsed form so the merge can reason about records.
 */
export function readLocalState(storage) {
  const out = {};
  if (!storage) return out;
  // The `length` / `key(i)` protocol, not `Object.keys` — on anything that is
  // Storage-*shaped* rather than a real Storage, `Object.keys` hands back the
  // object's own methods and the read silently returns nothing.
  let keys = [];
  try {
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k != null) keys.push(k);
      }
    } else {
      keys = Object.keys(storage);
    }
  } catch {
    return out;
  }
  for (const key of keys) {
    if (!isSyncedKey(key)) continue;
    try {
      out[key] = parse(storage.getItem(key));
    } catch {
      /* a key that will not read is a key we cannot sync */
    }
  }
  return out;
}

/**
 * Write a state map back to `Storage`.
 *
 * Only writes keys that actually differ, so an incoming sync does not fire a
 * `storage` event storm at the rest of the app. Returns the keys it changed —
 * the caller uses a non-empty result to decide whether a repaint is needed.
 *
 * `prune` deletes synced keys the incoming snapshot does not carry. Callers
 * applying a *full* snapshot from the server must pass it: without it, a key
 * deleted on another device survives here and gets pushed straight back up on
 * the next poll, so deletions never converge — they resurrect.
 */
export function writeLocalState(storage, state, { prune = false } = {}) {
  const changed = [];
  if (!storage || !state) return changed;

  if (prune) {
    for (const key of Object.keys(readLocalState(storage))) {
      if (key in state) continue;
      try {
        storage.removeItem(key);
        changed.push(key);
      } catch {
        /* nothing more we can do about a key that will not delete */
      }
    }
  }

  for (const [key, value] of Object.entries(state)) {
    if (!isSyncedKey(key)) continue;
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    let current = null;
    try {
      current = storage.getItem(key);
    } catch {
      current = null;
    }
    if (current === serialized) continue;
    try {
      if (value == null) storage.removeItem(key);
      else storage.setItem(key, serialized);
      changed.push(key);
    } catch {
      /* quota or private mode — skip the key, keep the rest */
    }
  }
  return changed;
}

/** True when two snapshots hold the same synced data. */
export function stateEquals(a, b) {
  const ka = Object.keys(a || {}).filter(isSyncedKey).sort();
  const kb = Object.keys(b || {}).filter(isSyncedKey).sort();
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i += 1) {
    if (ka[i] !== kb[i]) return false;
    if (JSON.stringify(a[ka[i]]) !== JSON.stringify(b[kb[i]])) return false;
  }
  return true;
}
