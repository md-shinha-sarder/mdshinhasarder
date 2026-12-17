import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { cloudflareWorkerDevPlugin } from "./backend/vite-worker-dev";

// https://vitejs.dev/config/
export default defineConfig(() => ({
  server: {
    host: "0.0.0.0",
    port: 3000,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), cloudflareWorkerDevPlugin()],
  resolve: {
    alias: [
      { find: "@/integrations/supabase", replacement: path.resolve(__dirname, "./database/supabase") },
      { find: "@/database", replacement: path.resolve(__dirname, "./database") },
      { find: "@/backend", replacement: path.resolve(__dirname, "./backend") },
      { find: "@", replacement: path.resolve(__dirname, "./frontend") },
    ],
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
  build: {
    outDir: "dist/client",
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-supabase": ["@supabase/supabase-js"],
        },
      },
    },
  },
}));
