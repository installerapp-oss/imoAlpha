import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AdminCallConsole } from './components/AdminCallConsole';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeadlessBroadcasterApp } from './components/HeadlessBroadcasterApp';
import './index.css';
import { initCapacitorNative } from './lib/native';

const searchParams =
  typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
const isHeadlessBroadcaster = searchParams?.get('headlessBroadcaster') === '1';
const isAdminCallRoute = searchParams?.get('admin-call') === '1';

if (!isHeadlessBroadcaster) {
  initCapacitorNative();
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    {isHeadlessBroadcaster ? (
      <HeadlessBroadcasterApp />
    ) : isAdminCallRoute ? (
      <AdminCallConsole />
    ) : (
      <App />
    )}
  </ErrorBoundary>
);
