import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['qaswa-logo.png', 'images/*.jpg'],
      manifest: {
        name: 'Qaswa Fabrications — Operations & CNC Suite',
        short_name: 'Qaswa Fab',
        description: 'Precision CNC Laser Cutting & Hydraulic Sheet Metal Bending Platform',
        theme_color: '#2E6FA3',
        background_color: '#F8FAFC',
        display: 'standalone',
        icons: [
          {
            src: '/qaswa-logo.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
