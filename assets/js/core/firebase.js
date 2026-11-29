/* Loads and initialises Firebase once, on demand. */
import { firebaseConfig, appCheckConfig, FIREBASE_SDK } from '../config.js';

/* Local testing against the Firebase emulators: open the site on
   localhost with ?emulator in the URL (it sticks for the tab). */
export const usingEmulator = (() => {
  try {
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    if (local && new URLSearchParams(location.search).has('emulator')) sessionStorage.setItem('ras-emulator', '1');
    return local && sessionStorage.getItem('ras-emulator') === '1';
  } catch (e) {
    return false;
  }
})();

export function isConfigured() {
  return usingEmulator || !!firebaseConfig;
}

let loading = null;

export function loadFirebase() {
  if (!loading) loading = init();
  return loading;
}

async function init() {
  const [appMod, A, F] = await Promise.all([
    import(`${FIREBASE_SDK}/firebase-app.js`),
    import(`${FIREBASE_SDK}/firebase-auth.js`),
    import(`${FIREBASE_SDK}/firebase-firestore.js`),
  ]);

  const config = usingEmulator
    ? { apiKey: 'demo-key', projectId: 'demo-ras', authDomain: 'localhost', appId: 'demo-app' }
    : firebaseConfig;

  const app = appMod.initializeApp(config);
  await startAppCheck(app);
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
  });

  if (usingEmulator) {
    A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  return { app, auth, db, A, F };
}

/* App Check: proves requests come from this site (not a script using
   the public config), via an invisible reCAPTCHA check. Set up in
   SETUP.md; Firebase only turns requests away once you enforce it in
   the console. Without a site key, or with the emulators, it's off. */
export const appCheckOn = () => !usingEmulator && !!(appCheckConfig && appCheckConfig.siteKey);

async function startAppCheck(app) {
  if (!appCheckOn()) return;
  try {
    const AC = await import(`${FIREBASE_SDK}/firebase-app-check.js`);
    const Provider = appCheckConfig.provider === 'v3' ? AC.ReCaptchaV3Provider : AC.ReCaptchaEnterpriseProvider;
    AC.initializeAppCheck(app, { provider: new Provider(appCheckConfig.siteKey), isTokenAutoRefreshEnabled: true });
  } catch (e) {
    // Sign-in still works where App Check isn't enforced; where it is, requests fail with a clear error.
    console.warn('App Check unavailable', e);
  }
}
