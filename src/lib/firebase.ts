import { initializeApp } from 'firebase/app';
import { getDatabase } from 'firebase/database';

export const firebaseConfig = {
  apiKey: 'AIzaSyBqlFQzFAAQudAvmBH_KXuDzkLE4gHO7qo',
  authDomain: 'whatsapp-channel-chat.firebaseapp.com',
  databaseURL: 'https://whatsapp-channel-chat-default-rtdb.firebaseio.com',
  projectId: 'whatsapp-channel-chat',
  storageBucket: 'whatsapp-channel-chat.firebasestorage.app',
  messagingSenderId: '906974342849',
  appId: '1:906974342849:web:1a7c5e560f29ab57da2e40',
};

const app = initializeApp(firebaseConfig);
export const rtdb = getDatabase(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface DatabaseErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

export function formatDatabaseErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes('permission_denied') || lower.includes('permission denied')) {
    return `Permission denied in project "${firebaseConfig.projectId}". Please check Firebase Realtime Database rules.`;
  }
  return raw;
}

export function handleDatabaseError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const friendly = formatDatabaseErrorMessage(error);
  const errInfo: DatabaseErrorInfo = {
    error: friendly,
    operationType,
    path,
  };
  console.warn('Database Error:', JSON.stringify(errInfo));
  throw new Error(friendly);
}
