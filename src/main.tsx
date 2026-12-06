import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '@fontsource/spectral/latin-500.css';
import '@fontsource/spectral/latin-600.css';
import './style.css';
import AuthGate from './Auth';
createRoot(document.getElementById('root')!).render(<AuthGate />);
