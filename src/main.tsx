import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './features/auth/AuthProvider';
import { ApplicationLogoProvider } from './features/branding/ApplicationLogoProvider';
import './styles/index.css';
import './styles/design-tokens.css';
import './styles/module-ribbon.css';
import './styles/module-design.css';
import './styles/apple-preview-shell.css';
import './styles/apple-preview-modules.css';
import './styles/apple-preview-operations.css';
import './styles/apple-preview-management.css';
import './styles/apple-preview-qhse.css';
import './styles/design-preview-switch.css';
import { installDesignDemoClient } from './lib/supabaseClient';
import { previewSupabaseClient } from './features/preview/previewSupabaseClient';
import { applyDesignPreviewAppearance, readDesignPreviewAppearance } from './features/preview/designPreviewAppearance';

if (import.meta.env.SEAPILOT_APPLE_DEMO === true) {
  installDesignDemoClient(previewSupabaseClient);
  applyDesignPreviewAppearance(readDesignPreviewAppearance());
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const reloadKey = 'seapilot:last-preload-recovery';
  const lastReload = Number(window.sessionStorage.getItem(reloadKey) || 0);
  if (Date.now() - lastReload > 10_000) {
    window.sessionStorage.setItem(reloadKey, String(Date.now()));
    window.location.reload();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ApplicationLogoProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ApplicationLogoProvider>
    </BrowserRouter>
  </StrictMode>,
);
