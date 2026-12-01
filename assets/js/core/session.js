/* ==========================================================
   Session: Google sign-in + the encrypted vault.

   status:
     loading      – working something out
     unconfigured – Firebase isn't connected yet (config.js)
     signedOut    – nobody signed in
     denied       – signed in, but the database rules don't allow
                    this account (i.e. not the owner)
     needsSetup   – owner signed in, vault not created yet
     locked       – vault exists, passphrase needed on this device
     unlocked     – keys in memory, data readable. With `local: true`
                    the data is kept on this device only (no account):
                    see useLocally()
     error        – something failed; `error` has a message
   ========================================================== */

import { loadFirebase, isConfigured } from './firebase.js';
import * as C from './crypto.js';
import { idbGet, idbSet, idbDel } from './idb.js';

let state = { status: 'loading', user: null, error: null, local: false };
let keys = null;
let vaultDoc = null;
let started = null;
const listeners = new Set();

function set(patch) {
  state = { ...state, ...patch };
  if (state.status === 'unlocked') keepStorage();
  for (const fn of [...listeners]) {
    try { fn(state); } catch (e) { console.error(e); }
  }
}

/* Ask the browser not to clear this site's storage when space runs low
   (or, on iPhone, after a week without a visit): the remembered keys
   and edits not yet synced live there. Asked once, after unlocking. */
let askedStorage = false;
function keepStorage() {
  if (askedStorage) return;
  askedStorage = true;
  try {
    const sm = navigator.storage;
    if (sm && sm.persist) sm.persisted().then(yes => yes || sm.persist()).catch(() => {});
  } catch (e) {}
}

export const getState = () => state;
export const getKeys = () => keys;

export function onChange(fn) {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}

export function start() {
  if (!started) started = boot();
  return started;
}

async function boot() {
  if (!isConfigured()) {
    if (!(await openLocal())) set({ status: 'unconfigured' });
    return;
  }
  let fb;
  try {
    fb = await loadFirebase();
  } catch (e) {
    console.error(e);
    if (await openLocal()) return;
    set({ status: 'error', error: "Couldn't load sign-in. Check your connection and reload." });
    return;
  }
  fb.A.onAuthStateChanged(fb.auth, user => {
    handleUser(user).catch(e => {
      console.error(e);
      set({ status: 'error', error: friendly(e) });
    });
  });
}

function userInfo(u) {
  return { uid: u.uid, name: u.displayName || '', email: u.email || '', photo: u.photoURL || '' };
}

const keysRef = (fb, uid) => fb.F.doc(fb.db, 'users', uid, 'meta', 'keys');

async function handleUser(user) {
  keys = null;
  vaultDoc = null;
  if (!user) {
    if (!(await openLocal())) set({ status: 'signedOut', user: null, error: null, local: false });
    return;
  }

  set({ status: 'loading', user: userInfo(user), error: null, local: false });

  // Remembered device: unlock straight away (works offline too).
  const remembered = await idbGet('keys', user.uid).catch(() => null);
  if (remembered && remembered.dataKey && remembered.idKey) {
    keys = remembered;
    set({ status: 'unlocked' });
    return;
  }
  await refreshVault();
}

async function refreshVault() {
  const fb = await loadFirebase();
  const uid = state.user.uid;
  try {
    const snap = await fb.F.getDoc(keysRef(fb, uid));
    vaultDoc = snap.exists() ? snap.data() : null;
    set({ status: vaultDoc ? 'locked' : 'needsSetup', error: null });
  } catch (e) {
    if (isAppCheckError(e)) throw e;
    if (e.code === 'permission-denied') set({ status: 'denied', error: null });
    else throw e;
  }
}

/** Re-check after an error or after the database rules change. */
export async function retry() {
  if (!state.user) return start();
  set({ status: 'loading', error: null });
  try { await refreshVault(); } catch (e) { set({ status: 'error', error: friendly(e) }); }
}

export async function signIn() {
  const fb = await loadFirebase();
  try {
    await fb.A.signInWithPopup(fb.auth, new fb.A.GoogleAuthProvider());
    return true;
  } catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return false;
    if (e.code === 'auth/popup-blocked') throw new Error('Your browser blocked the sign-in window. Allow pop-ups for this site and try again.');
    throw new Error(friendly(e));
  }
}

export async function signOut() {
  const uid = state.user && state.user.uid;
  keys = null;
  if (uid) await idbDel('keys', uid).catch(() => {});
  const fb = await loadFirebase();
  await fb.A.signOut(fb.auth);
}

/** Create the vault. Returns the recovery key to show once. */
export async function setupVault(passphrase, remember) {
  const fb = await loadFirebase();
  const uid = state.user.uid;
  const master = C.randomBytes(32);
  const recoveryCode = C.makeRecoveryCode();

  const doc = {
    v: 1,
    passphrase: await C.sealMaster(master, passphrase, C.PASSPHRASE_ITERATIONS),
    recovery: await C.sealMaster(master, C.normalizeRecoveryCode(recoveryCode), C.RECOVERY_ITERATIONS),
    createdAt: fb.F.serverTimestamp(),
  };

  // Never overwrite a vault another device may have just created.
  await fb.F.runTransaction(fb.db, async tx => {
    const ref = keysRef(fb, uid);
    if ((await tx.get(ref)).exists()) throw new Error('A vault already exists for this account. Reload the page to unlock it.');
    tx.set(ref, doc);
  });

  vaultDoc = doc;
  await activate(master, remember);
  return recoveryCode;
}

export async function unlock(passphrase, remember) {
  if (!vaultDoc) await refreshVault();
  const master = await C.openMaster(vaultDoc.passphrase, passphrase);
  await activate(master, remember);
}

/** Unlock with the recovery key and choose a new passphrase. */
export async function recover(recoveryCode, newPassphrase, remember) {
  if (!vaultDoc) await refreshVault();
  const master = await C.openMaster(vaultDoc.recovery, C.normalizeRecoveryCode(recoveryCode));
  const fb = await loadFirebase();
  const sealed = await C.sealMaster(master, newPassphrase, C.PASSPHRASE_ITERATIONS);
  await fb.F.setDoc(keysRef(fb, state.user.uid), { passphrase: sealed }, { merge: true });
  vaultDoc = { ...vaultDoc, passphrase: sealed };
  await activate(master, remember);
}

/** Choose a new passphrase, knowing the current one. Only the
    passphrase's sealed copy changes: the data key and the recovery
    key stay the same, so nothing needs re-encrypting. */
export async function changePassphrase(current, next) {
  if (state.status !== 'unlocked' || state.local) throw new Error('Unlock your vault first');
  const fb = await loadFirebase();
  const ref = keysRef(fb, state.user.uid);
  const snap = await fb.F.getDoc(ref);
  if (!snap.exists()) throw new Error('No vault found for this account.');
  const master = await C.openMaster(snap.data().passphrase, current);
  try {
    const sealed = await C.sealMaster(master, next, C.PASSPHRASE_ITERATIONS);
    await fb.F.updateDoc(ref, { passphrase: sealed });
    vaultDoc = { ...snap.data(), passphrase: sealed };
  } finally {
    master.fill(0);
  }
}

/* ---------- This device only (no account) ----------

   The tools work without signing in: a random key is made on this
   device (kept like a remembered device's keys), and the store keeps
   everything in this browser's encrypted storage, never sending it
   anywhere. Signing in later moves it into the account (store.js,
   adoptLocalData). */

export const LOCAL_UID = 'local';
const LOCAL_USER = { uid: LOCAL_UID, name: 'This device only', email: '', photo: '' };
const LOCAL_FLAG = 'ras-local';

export function usesLocal() {
  try { return localStorage.getItem(LOCAL_FLAG) === '1'; } catch (e) { return false; }
}

/** Keys for the device-only data, if there are any. */
export async function localKeys() {
  const k = await idbGet('keys', LOCAL_UID).catch(() => null);
  return k && k.dataKey && k.idKey ? k : null;
}

/** Start (or reopen) using the tools on this device only. */
export async function useLocally() {
  let k = await localKeys();
  if (!k) {
    const master = C.randomBytes(32);
    k = await C.deriveKeys(master);
    master.fill(0);
    await idbSet('keys', LOCAL_UID, k);
  }
  try { localStorage.setItem(LOCAL_FLAG, '1'); } catch (e) {}
  keys = k;
  set({ status: 'unlocked', user: LOCAL_USER, error: null, local: true });
}

/** Signed out: go back to the device-only data if it's in use. */
async function openLocal() {
  if (!usesLocal()) return false;
  try { await useLocally(); return true; } catch (e) { console.error(e); return false; }
}

/** After the device-only data has moved into the account (or been erased). */
export async function forgetLocal() {
  try { localStorage.removeItem(LOCAL_FLAG); } catch (e) {}
  await idbDel('keys', LOCAL_UID).catch(() => {});
}

/** Leave the device-only mode (its data stays until erased or moved). */
export async function stopLocal() {
  try { localStorage.removeItem(LOCAL_FLAG); } catch (e) {}
  keys = null;
  set({ status: isConfigured() ? 'signedOut' : 'unconfigured', user: null, error: null, local: false });
}

async function activate(master, remember) {
  keys = await C.deriveKeys(master);
  master.fill(0);
  const uid = state.user.uid;
  if (remember) await idbSet('keys', uid, keys).catch(e => console.warn('Could not remember device', e));
  else await idbDel('keys', uid).catch(() => {});
  set({ status: 'unlocked', error: null });
}

/** Forget the keys on this device; the passphrase is needed again. */
export async function lock() {
  if (!state.user || state.local) return;
  keys = null;
  await idbDel('keys', state.user.uid).catch(() => {});
  set({ status: 'loading' });
  try { await refreshVault(); } catch (e) { set({ status: 'error', error: friendly(e) }); }
}

const isAppCheckError = e => /app.?check|attestation/i.test(`${e && e.code} ${e && e.message}`);

function friendly(e) {
  if (!e) return 'Something went wrong.';
  if (isAppCheckError(e)) {
    return "This browser couldn't confirm it's using the real site (App Check). Reload and try again; if it keeps happening, an ad or tracker blocker may be stopping Google's reCAPTCHA check.";
  }
  if (e.code === 'unavailable' || /offline/i.test(e.message || '')) {
    return "You're offline. Connect once to unlock on this device.";
  }
  if (e.code === 'auth/network-request-failed') return "Couldn't reach Google. Check your connection.";
  if (e.code === 'auth/unauthorized-domain') return 'This web address isn\'t authorised for sign-in yet (Firebase → Authentication → Settings → Authorised domains).';
  return e.message || 'Something went wrong.';
}
