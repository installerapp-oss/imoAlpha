import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, type Firestore } from 'firebase/firestore';

export const SCREEN_SHERE_VIEWER_URL = 'https://mstnusratjahanrupa.github.io/Screen-shere2/';

// Public Firebase client configuration matching https://mstnusratjahanrupa.github.io/Screen-shere2/
export const screenShereFirebaseConfig = {
  apiKey: 'AIzaSyAumHFSoc2vNQRTJ_qEb9AFaSB8WDmOv_I',
  authDomain: 'gen-lang-client-0702169967.firebaseapp.com',
  projectId: 'gen-lang-client-0702169967',
  storageBucket: 'gen-lang-client-0702169967.firebasestorage.app',
  messagingSenderId: '96144172668',
  appId: '1:96144172668:web:bb7c52fc6275da8390cbf9',
  firestoreDatabaseId: 'ai-studio-remixcastdesk-45b49879-13af-473f-ae55-9ad89e50dc5a',
};

const SECONDARY_APP_NAME = 'screenShere';

function getOrCreateScreenShereApp(): FirebaseApp {
  const existing = getApps().find((a) => a.name === SECONDARY_APP_NAME);
  if (existing) return existing;
  return initializeApp(
    {
      apiKey: screenShereFirebaseConfig.apiKey,
      authDomain: screenShereFirebaseConfig.authDomain,
      projectId: screenShereFirebaseConfig.projectId,
      storageBucket: screenShereFirebaseConfig.storageBucket,
      messagingSenderId: screenShereFirebaseConfig.messagingSenderId,
      appId: screenShereFirebaseConfig.appId,
    },
    SECONDARY_APP_NAME
  );
}

export const screenShereApp: FirebaseApp = getOrCreateScreenShereApp();
export const screenShereDb: Firestore = getFirestore(
  screenShereApp,
  screenShereFirebaseConfig.firestoreDatabaseId
);

export const FIRESTORE_QUOTA_MESSAGE =
  'Daily Firestore quota reached. Real-time sync will resume after the daily reset.';

export enum FirestoreOperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
}

export function isFirestoreQuotaError(error: unknown): boolean {
  if (!error) return false;
  const msg = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  return (
    code === 'resource-exhausted' ||
    msg.toLowerCase().includes('quota exceeded') ||
    msg.toLowerCase().includes('resource-exhausted')
  );
}

export function handleScreenShereError(
  error: unknown,
  operation: FirestoreOperationType,
  path: string
): void {
  const msg = error instanceof Error ? error.message : String(error);
  console.warn('[ScreenShere Sync]', operation, path, msg);
}
