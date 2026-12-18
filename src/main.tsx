import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

let applyUpdate: ((reloadPage?: boolean) => Promise<void>) | null = null;

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    window.dispatchEvent(new CustomEvent('notaviva:update-available'));
  },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    const check = () => {
      void registration.update().catch(() => undefined);
    };
    window.setInterval(check, 5 * 60 * 1000);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  },
});
applyUpdate = updateSW;

window.addEventListener('notaviva:apply-update', () => {
  if (applyUpdate) {
    void applyUpdate(true);
  } else {
    window.location.reload();
  }
});

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
