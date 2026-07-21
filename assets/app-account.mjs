/**
 * Dashboard account: sign in, and keep this browser's data in step with the
 * user's other devices.
 *
 * Everything personal in the app — the garage, the fuel log, pinned markets,
 * home countries, display preferences — lives in localStorage. That is one
 * cache clear from gone and does not follow anyone from laptop to phone.
 * Signing in fixes both; signing out changes nothing about how the app works.
 *
 * Shape of it:
 *
 *   - Identity is Supabase (Google OAuth, or a magic link for everyone else),
 *     the same project and the same `AuthClient` the `/account` API-keys page
 *     uses, under the same `ppx-auth` storage key — the same Supabase user on
 *     both. They are separate origins, though, so localStorage is not shared
 *     and signing in on one host does not sign you in on the other.
 *   - State lives in Supabase Postgres (`public.user_state`), written from the
 *     browser through PostgREST with the user's own token. RLS is the whole
 *     access-control story; see `supabase/migrations/0001_user_state.sql`.
 *   - The 102 KB auth bundle is imported lazily. A signed-out visitor looking
 *     up petrol prices never downloads it.
 *
 * Applying an incoming change reloads the page rather than trying to repaint a
 * live dashboard from underneath itself. There is no global repaint hook here,
 * and a half-updated garage would be worse than a reload.
 */
import { mergeState, readLocalState, writeLocalState, stateEquals } from './app-account-sync.mjs';

const AUTH_STORAGE_KEY = 'ppx-auth';
const SYNC_META_KEY = 'ppx:sync:meta'; // { version, pushedAt } — never itself synced
const REDIRECT_PATH = '/me';
const POLL_MS = 5000;

let client = null;
let cfg = null;
let session = null;
let lastPushed = null; // snapshot of what we believe the server holds
let pollTimer = null;
let pendingReload = false;
let syncing = false; // guards against overlapping reconciles
let statusNote = '';

const el = () => document.getElementById('app-account-body');

/**
 * The settings sheet pins its page container to a measured pixel height and
 * clips the overflow. Everything here draws *after* that measurement, so each
 * render has to ask for a re-measure or it is simply invisible below the fold.
 */
function afterRender() {
  try {
    if (typeof window.__appResizeSettingsPage === 'function') window.__appResizeSettingsPage();
  } catch {
    /* the sheet is not on screen; nothing to resize */
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/* ---------- sync bookkeeping ---------- */

function readMeta() {
  try {
    return JSON.parse(localStorage.getItem(SYNC_META_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

/**
 * `userId` is stamped here rather than at each call site: it is what detects a
 * different person signing in on a shared device, and a single call that forgot
 * to carry it would silently re-enable uploading one user's data into another
 * user's account.
 */
function writeMeta(meta) {
  try {
    const userId = session && session.user ? session.user.id : (readMeta().userId || null);
    localStorage.setItem(SYNC_META_KEY, JSON.stringify({ ...meta, userId }));
  } catch {
    /* private mode — sync still works, it just re-pulls more often */
  }
}

/* ---------- PostgREST ---------- */

function restHeaders() {
  return {
    apikey: cfg.anonKey,
    Authorization: 'Bearer ' + session.access_token,
    'Content-Type': 'application/json',
  };
}

/**
 * Thrown when `public.user_state` does not exist yet — the migration in
 * `supabase/migrations/0001_user_state.sql` has not been run. Sign-in still
 * works perfectly in that state, so this is a *configuration* message, not an
 * error to wave at the user.
 */
const SYNC_UNCONFIGURED = 'sync_unconfigured';

/** True for the PostgREST shapes that mean "no such table". */
async function isMissingTable(res) {
  if (res.status !== 404 && res.status !== 400) return false;
  try {
    const body = await res.clone().json();
    const code = String(body.code || '');
    const message = String(body.message || '');
    return code === '42P01' || code.startsWith('PGRST20') || /could not find the table/i.test(message);
  } catch {
    return res.status === 404;
  }
}

/** The user's row, or null when they have never synced. */
async function fetchRemote() {
  const url = cfg.url + '/rest/v1/user_state?select=state,version,updated_at&limit=1';
  const res = await fetch(url, { headers: restHeaders() });
  if (!res.ok) {
    if (await isMissingTable(res)) throw new Error(SYNC_UNCONFIGURED);
    throw new Error('sync_read_failed_' + res.status);
  }
  const rows = await res.json();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

/** Create the row the first time this account ever syncs. */
async function insertRemote(state) {
  const res = await fetch(cfg.url + '/rest/v1/user_state', {
    method: 'POST',
    headers: { ...restHeaders(), Prefer: 'return=representation' },
    body: JSON.stringify({ user_id: session.user.id, state, version: 1 }),
  });
  // 409 = someone else created it between our read and our write.
  if (res.status === 409) return null;
  if (!res.ok) throw new Error('sync_insert_failed_' + res.status);
  const rows = await res.json();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

/**
 * Write `state` only if the server is still on `expectedVersion`.
 *
 * A blind upsert is what makes a sync eat data: two devices that both wrote
 * while offline would each overwrite the other, and whoever finished second
 * would silently win. The version predicate turns that into a *detectable*
 * conflict — PostgREST matches no row and returns an empty array — which the
 * caller resolves by re-reading and merging rather than by guessing.
 *
 * @returns {object|null} the stored row, or null when someone else got there first
 */
async function updateRemote(state, expectedVersion) {
  const url =
    cfg.url +
    '/rest/v1/user_state?user_id=eq.' +
    encodeURIComponent(session.user.id) +
    '&version=eq.' +
    encodeURIComponent(expectedVersion);
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { ...restHeaders(), Prefer: 'return=representation' },
    body: JSON.stringify({ state, version: expectedVersion + 1, updated_at: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error('sync_write_failed_' + res.status);
  const rows = await res.json();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

/**
 * Commit `state`, resolving a lost race by merging with whatever the winner
 * wrote and trying again. Bounded — a device that cannot win in three rounds is
 * in a fight it should stop picking, and its data is still safe locally.
 */
async function commitRemote(state, expectedVersion, attempt = 0) {
  const row = await updateRemote(state, expectedVersion);
  if (row) return row;
  if (attempt >= 2) throw new Error('sync_conflict_unresolved');

  const current = await fetchRemote();
  if (!current) {
    const created = await insertRemote(state);
    if (created) return created;
    return commitRemote(state, 0, attempt + 1);
  }
  // Someone else's write landed first. Union rather than pick a winner: both
  // sides are real edits by the same person on different devices.
  const merged = mergeState(
    { state, updatedAt: new Date().toISOString() },
    { state: current.state || {}, updatedAt: current.updated_at },
  );
  writeLocalState(localStorage, merged, { prune: true });
  return commitRemote(merged, Number(current.version) || 0, attempt + 1);
}

/* ---------- the sync itself ---------- */

/**
 * Reconcile this device with the server.
 *
 * `reason` is `'signin'` for the one moment two independent histories can
 * legitimately both hold real data — that is the only time a union merge runs.
 * Afterwards the newer version simply wins, so deleting a car on one device
 * propagates instead of coming back.
 */
async function reconcile(reason) {
  if (!session || !cfg) return;

  const local = readLocalState(localStorage);
  const meta = readMeta();
  let remote = null;

  /* Signing out deliberately leaves this device's data in place, so on a shared
     device the next person to sign in arrives with the previous person's garage
     and fuel log sitting in localStorage. Uploading that would file one user's
     data under another user's account. `meta.userId` is only ever set after a
     successful sync, so its presence also means the previous user's data is
     safely on the server and can be pruned from here. */
  const switchingUser = Boolean(meta.userId) && meta.userId !== session.user.id;

  try {
    remote = await fetchRemote();
  } catch (err) {
    if (err && err.message === SYNC_UNCONFIGURED) {
      // Signed in fine, but there is nowhere to sync to yet. Say so plainly and
      // stop the poll rather than retrying a table that will not appear on its
      // own — and never imply the user's data is at risk, because it is not.
      stopSyncLoop();
      setStatus('You’re signed in. Syncing across devices isn’t switched on yet — your data is saved on this device.');
      return;
    }
    setStatus('Could not reach sync just now. Your data is safe on this device.');
    return;
  }

  // A different person on the same device. Never merge — adopt their account's
  // data wholesale, or start them clean if the account is new.
  if (switchingUser) {
    const incoming = remote ? remote.state || {} : {};
    writeLocalState(localStorage, incoming, { prune: true });
    const version = remote ? Number(remote.version) || 1 : 1;
    if (!remote) await insertRemote({});
    lastPushed = incoming;
    writeMeta({ userId: session.user.id, version, pushedAt: Date.now() });
    pendingReload = true;
    setStatus('Signed in. Loading your data…');
    setTimeout(() => window.location.reload(), 900);
    return;
  }

  // Nothing on the server yet: this device's data becomes the account's data.
  if (!remote) {
    const row = (await insertRemote(local)) || (await commitRemote(local, 0));
    lastPushed = local;
    writeMeta({ userId: session.user.id, version: row ? row.version : 1, pushedAt: Date.now() });
    setStatus('Backed up.');
    return;
  }

  const remoteState = remote.state || {};
  const remoteVersion = Number(remote.version) || 0;
  const seenVersion = Number(meta.version) || 0;

  if (reason === 'signin') {
    // Both sides may hold real, hand-entered data. Union, never replace.
    const merged = mergeState(
      { state: local, updatedAt: meta.pushedAt ? new Date(meta.pushedAt).toISOString() : null },
      { state: remoteState, updatedAt: remote.updated_at },
    );
    const changed = writeLocalState(localStorage, merged, { prune: true });
    const row = await commitRemote(merged, remoteVersion);
    lastPushed = merged;
    writeMeta({ version: row ? row.version : remoteVersion + 1, pushedAt: Date.now() });

    if (changed.length) {
      // Data arrived that the running page is not showing. Reload rather than
      // repaint a live dashboard from underneath itself.
      pendingReload = true;
      setStatus('Merged your data from this device and your account. Reloading…');
      setTimeout(() => window.location.reload(), 900);
    } else {
      setStatus('Everything is in sync.');
    }
    return;
  }

  // Steady state: has someone else moved us on?
  if (remoteVersion > seenVersion) {
    // Record that we have seen this version even when the states already match,
    // or every poll re-runs this comparison for the life of the session.
    writeMeta({ version: remoteVersion, pushedAt: Date.now() });
    if (!stateEquals(remoteState, local)) {
      // A full snapshot from the server: prune, so a key deleted on another
      // device stays deleted instead of being pushed back up from here.
      const changed = writeLocalState(localStorage, remoteState, { prune: true });
      lastPushed = remoteState;
      if (changed.length) {
        pendingReload = true;
        setStatus('Updated from another device.');
        render();
      }
      return;
    }
    lastPushed = remoteState;
    return;
  }

  // Otherwise: have we moved on?
  if (!stateEquals(local, lastPushed || remoteState)) {
    const row = await commitRemote(local, remoteVersion);
    lastPushed = local;
    writeMeta({ version: row ? row.version : remoteVersion + 1, pushedAt: Date.now() });
    setStatus('Saved.');
  }
}

/**
 * Run a reconcile, never more than one at a time.
 *
 * `reconcile` does a network round trip or two, which is longer than the poll
 * interval on a slow connection. Overlapping runs would read the same version,
 * both write, and hand each other avoidable conflicts to resolve. A skipped
 * tick costs nothing — the next one is five seconds away.
 */
function safeReconcile(reason) {
  if (syncing) return;
  syncing = true;
  reconcile(reason)
    .catch(() => {
      setStatus('Sync paused — your data is safe on this device.');
    })
    .finally(() => {
      syncing = false;
    });
}

function startSyncLoop() {
  stopSyncLoop();
  // localStorage has no same-tab change event, and hooking every writer in the
  // app would mean touching code that has nothing to do with accounts. A cheap
  // poll over a few dozen keys is the honest trade.
  pollTimer = setInterval(() => {
    if (pendingReload || document.hidden) return;
    const local = readLocalState(localStorage);
    if (!stateEquals(local, lastPushed)) safeReconcile('poll');
  }, POLL_MS);

  document.addEventListener('visibilitychange', onVisible);
}

function stopSyncLoop() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  document.removeEventListener('visibilitychange', onVisible);
}

function onVisible() {
  if (!document.hidden && session && !pendingReload) safeReconcile('focus');
}

/* ---------- view ---------- */

function setStatus(text) {
  statusNote = text || '';
  const node = document.getElementById('app-account-status');
  if (node) {
    node.textContent = statusNote;
    // A longer message can wrap to another line; the sheet must follow.
    afterRender();
  } else {
    render();
  }
}

function renderUnavailable() {
  const root = el();
  if (!root) return;
  root.innerHTML =
    '<p class="app-account-lede">Accounts aren’t switched on yet. Everything you save — your garage, ' +
    'fuel log and pinned markets — stays on this device in the meantime.</p>';
  afterRender();
}

function renderSignedOut(errorText) {
  const root = el();
  if (!root) return;
  root.innerHTML =
    '<p class="app-account-lede">Sign in to keep your garage, fuel log and pinned markets — ' +
    'so they survive clearing your browser, and follow you to your phone.</p>' +
    (errorText ? '<p class="app-account-error">' + esc(errorText) + '</p>' : '') +
    '<button type="button" class="app-account-btn app-account-btn--primary" id="app-account-google">' +
      'Continue with Google' +
    '</button>' +
    '<div class="app-account-or"><span>or</span></div>' +
    '<form class="app-account-magic" id="app-account-magic">' +
      '<label class="app-account-label" for="app-account-email">Email me a sign-in link</label>' +
      '<div class="app-account-row">' +
        '<input class="app-account-input" id="app-account-email" type="email" name="email" ' +
          'autocomplete="email" inputmode="email" placeholder="you@example.com" required>' +
        '<button type="submit" class="app-account-btn" id="app-account-send">Send</button>' +
      '</div>' +
    '</form>' +
    '<p class="app-account-foot">No password to remember. We only ever store your email ' +
    'and the data you save in the app.</p>';

  const google = document.getElementById('app-account-google');
  if (google) {
    google.addEventListener('click', () => {
      google.disabled = true;
      client.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + REDIRECT_PATH },
      }).catch(() => {
        google.disabled = false;
        renderSignedOut('Could not start Google sign-in. Try the email link instead.');
      });
    });
  }

  const form = document.getElementById('app-account-magic');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('app-account-email');
      const send = document.getElementById('app-account-send');
      const email = (input.value || '').trim();
      if (!email) return;
      send.disabled = true;
      send.textContent = 'Sending…';
      try {
        const { error } = await client.signInWithOtp({
          email,
          options: { emailRedirectTo: window.location.origin + REDIRECT_PATH },
        });
        if (error) throw error;
        root.innerHTML =
          '<p class="app-account-lede">Check <strong>' + esc(email) + '</strong> for a sign-in link. ' +
          'It expires in an hour. You can close this page — the link opens the app signed in.</p>';
        afterRender();
      } catch (err) {
        send.disabled = false;
        send.textContent = 'Send';
        const note = document.createElement('p');
        note.className = 'app-account-error';
        note.textContent = (err && /rate|limit/i.test(String(err.message || err)))
          ? 'Too many links requested. Wait a few minutes and try again.'
          : 'Could not send the link. Check the address and try again.';
        form.appendChild(note);
      }
    });
  }
  afterRender();
}

function renderSignedIn() {
  const root = el();
  if (!root) return;
  const email = (session && session.user && session.user.email) || 'your account';
  root.innerHTML =
    '<p class="app-account-lede">Signed in as <strong>' + esc(email) + '</strong></p>' +
    '<p class="app-account-status" id="app-account-status">' + esc(statusNote || 'Everything is in sync.') + '</p>' +
    (pendingReload
      ? '<button type="button" class="app-account-btn app-account-btn--primary" id="app-account-reload">Show the updated data</button>'
      : '') +
    '<p class="app-account-foot">Your garage, fuel log, pinned markets and display ' +
    'preferences are saved to your account and kept in step across your devices.</p>' +
    '<button type="button" class="app-account-btn" id="app-account-signout">Sign out</button>' +
    '<p class="app-account-foot">Signing out leaves this device’s data exactly where it is. ' +
    'Buying API data? Your keys live at <a href="https://petrolprice.xyz/account">petrolprice.xyz/account</a>.</p>';

  const reload = document.getElementById('app-account-reload');
  if (reload) reload.addEventListener('click', () => window.location.reload());

  const out = document.getElementById('app-account-signout');
  if (out) {
    out.addEventListener('click', async () => {
      out.disabled = true;
      stopSyncLoop();
      try {
        await client.signOut();
      } catch {
        /* the local session is cleared either way */
      }
    });
  }
  afterRender();
}

function render() {
  if (!el()) return;
  if (!cfg || !client) renderUnavailable();
  else if (session) renderSignedIn();
  else renderSignedOut('');
  afterRender();
}

/* ---------- boot ---------- */

let booted = null;

/**
 * Lazily brings up auth. Called when the Account view is first opened, or
 * immediately on load when this browser already has a session or is coming
 * back from an OAuth/magic-link redirect.
 */
export function initAccount() {
  if (booted) return booted;
  booted = (async () => {
    try {
      const res = await fetch('/api/auth/config');
      if (!res.ok) {
        render();
        return;
      }
      cfg = await res.json();
      cfg.url = String(cfg.url || '').replace(/\/$/, '');
    } catch {
      render();
      return;
    }

    const { AuthClient } = await import('./vendor/supabase/supabase-auth.min.mjs');
    client = new AuthClient({
      url: cfg.url + '/auth/v1',
      headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey },
      storageKey: AUTH_STORAGE_KEY,
      flowType: 'pkce',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    });

    // Supabase reports sign-in failures in the URL fragment.
    let failed = false;
    try {
      failed = /error=/.test(window.location.hash);
      if (failed) window.history.replaceState(null, '', window.location.pathname);
    } catch {
      /* history is not essential */
    }

    client.onAuthStateChange((event, next) => {
      const hadSession = Boolean(session);
      session = next || null;

      if (!session) {
        stopSyncLoop();
        lastPushed = null;
        render();
        return;
      }

      render();
      startSyncLoop();
      // A brand-new session is the merge moment; a restored one is not.
      safeReconcile(!hadSession && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && isFreshSignIn()
        ? 'signin'
        : 'resume');
    });

    if (failed) renderSignedOut('Sign-in didn’t complete. Nothing was changed — try again.');
  })();
  return booted;
}

/**
 * True when this load is the return leg of a sign-in, rather than a page that
 * simply had a session already. Only the former should union-merge.
 */
function isFreshSignIn() {
  try {
    if (/[?&]code=/.test(window.location.search)) return true;
    return !readMeta().version;
  } catch {
    return true;
  }
}

/** Does this browser already hold a session? Cheap — no bundle download. */
function hasStoredSession() {
  try {
    return Boolean(localStorage.getItem(AUTH_STORAGE_KEY));
  } catch {
    return false;
  }
}

function shouldBootEagerly() {
  try {
    if (hasStoredSession()) return true;
    if (/[?&]code=/.test(window.location.search)) return true;
    if (/error=|access_token=/.test(window.location.hash)) return true;
  } catch {
    /* fall through */
  }
  return false;
}

// Opening the Account view is the other entry point; app-settings.js calls this.
window.__ppxAccountInit = initAccount;

if (shouldBootEagerly()) {
  initAccount();
}
