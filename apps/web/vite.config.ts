import { defineConfig, loadEnv } from 'vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import tailwindcss from '@tailwindcss/vite';
import viteReact from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), 'VITE_');
  const apiBaseUrl =
    process.env['VITE_API_BASE_URL'] ??
    fileEnv['VITE_API_BASE_URL'] ??
    process.env['VITE_API_URL'] ??
    fileEnv['VITE_API_URL'];
  const appName = process.env['VITE_APP_NAME'] ?? fileEnv['VITE_APP_NAME'];
  const appUrl = process.env['VITE_APP_URL'] ?? fileEnv['VITE_APP_URL'];

  return {
    define: {
      __DMS_VITE_API_BASE_URL__: JSON.stringify(apiBaseUrl),
      __DMS_VITE_APP_NAME__: JSON.stringify(appName),
      __DMS_VITE_APP_URL__: JSON.stringify(appUrl),
    },
    resolve: {
      tsconfigPaths: true,
    },
    server: {
      port: 3000,
    },
    plugins: [tailwindcss(), tanstackStart(), viteReact()],
  };
});
