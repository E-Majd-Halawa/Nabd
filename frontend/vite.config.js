import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// تطبيقان في مشروع واحد (صفحتا دخول): موقع نبض العام في "/" ولوحة العيادة في "/clinic/".
// أُبقيا منفصلين لأن ملفَّي CSS يعرّفان الأصناف نفسها (.btn, header ...) ويتعارضان لو جُمعا.
const API = process.env.CLINIC_SERVER || 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  appType: 'mpa',
  build: {
    rollupOptions: {
      input: { site: resolve(__dirname, 'index.html'), clinic: resolve(__dirname, 'clinic/index.html') },
    },
  },
  server: {
    proxy: {
      '/api': API,
      '/socket.io': { target: API, ws: true },
    },
  },
});
