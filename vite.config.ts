import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { buildInfo } from './tools/build-info';

// Tauri 需要固定且严格的端口；忽略 src-tauri 变更避免无谓热重载。
export default defineConfig({
  plugins: [react()],
  define: { __ANCHOR_BUILD_INFO__: JSON.stringify(buildInfo()) },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/_tmp/**'] },
  },
});
