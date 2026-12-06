import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { localPlugin } from './server/local.mjs';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [
      react(),
      ...(env.VITE_SUPABASE_URL || env.VITE_SUPABASE_PUBLISHABLE_KEY ? [] : [localPlugin()]),
    ],
    server: {
      watch: { ignored: ['**/.koottu-data/**', '**/test-results/**'] },
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.koottu-data/**'] },
    },
  };
});
