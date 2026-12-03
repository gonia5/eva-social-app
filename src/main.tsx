import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initDevQaErrorCapture } from './lib/devQaSandbox';

initDevQaErrorCapture();

// Aggressively protect against "URI malformed" crash on boot if browser URL contains an invalid sequence
try {
  decodeURI(window.location.pathname);
  decodeURIComponent(window.location.search);
  decodeURIComponent(window.location.hash);
} catch {
  try {
    window.history.replaceState(null, '', '/');
  } catch {}
}

if ('serviceWorker' in navigator) {
  const host = window.location.hostname || '';
  const isPreviewHost =
    host.includes('.run.app') ||
    host.includes('aistudio') ||
    host.includes('localhost') ||
    host === '127.0.0.1';

  if (!isPreviewHost) {
    (async () => {
      try {
        const res = await fetch('/service-worker.js', {
          method: 'HEAD',
          redirect: 'manual',
          cache: 'no-store',
        });
        if (!res.ok || res.redirected || res.type === 'opaqueredirect') {
          return;
        }
        await navigator.serviceWorker
          .register('/service-worker.js')
          .catch(() => {});
      } catch {
        // Silently ignore service worker registration errors
      }
    })();
  }
}

createRoot(document.getElementById('root')!).render(<App />);

