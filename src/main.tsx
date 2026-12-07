// Bundled offline UI & English webfonts (SIL OFL 1.1 — zero CDN requests)
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/400-italic.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/700.css';
import '@fontsource/source-serif-4/400.css';
import '@fontsource/source-serif-4/400-italic.css';
import '@fontsource/source-serif-4/700.css';
import '@fontsource/lora/400.css';
import '@fontsource/lora/400-italic.css';
import '@fontsource/lora/700.css';

// Bundled offline Traditional & Modern Hebrew webfonts (SIL OFL 1.1)
import '@fontsource/frank-ruhl-libre/400.css';
import '@fontsource/frank-ruhl-libre/500.css';
import '@fontsource/frank-ruhl-libre/700.css';
import '@fontsource/david-libre/400.css';
import '@fontsource/david-libre/700.css';
import '@fontsource/noto-serif-hebrew/400.css';
import '@fontsource/noto-serif-hebrew/700.css';
import '@fontsource/noto-rashi-hebrew/400.css';
import '@fontsource/noto-rashi-hebrew/700.css';
import '@fontsource/tinos/400.css';
import '@fontsource/tinos/400-italic.css';
import '@fontsource/tinos/700.css';
import '@fontsource/heebo/400.css';
import '@fontsource/heebo/700.css';
import '@fontsource/assistant/400.css';
import '@fontsource/assistant/700.css';
import '@fontsource/ibm-plex-sans-hebrew/400.css';
import '@fontsource/ibm-plex-sans-hebrew/700.css';
import '@fontsource/miriam-libre/400.css';
import '@fontsource/miriam-libre/700.css';
import '@fontsource/rubik/400.css';
import '@fontsource/rubik/400-italic.css';
import '@fontsource/rubik/700.css';
import '@fontsource/alef/400.css';
import '@fontsource/alef/700.css';

import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { RendererErrorBoundary } from './components/RendererErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <RendererErrorBoundary>
    <App />
  </RendererErrorBoundary>
);
