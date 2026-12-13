import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./frontend/test/setup.ts"],
    include: [
      "frontend/**/*.{test,spec}.{ts,tsx}",
      "worker/**/*.{test,spec}.{ts,tsx}",
      "functions/**/*.{test,spec}.{ts,tsx}",
    ],
  },
  resolve: {
    alias: [
      { find: "@/integrations/supabase", replacement: path.resolve(__dirname, "./database/supabase") },
      { find: "@/database", replacement: path.resolve(__dirname, "./database") },
      { find: "@/backend", replacement: path.resolve(__dirname, "./backend") },
      { find: "@", replacement: path.resolve(__dirname, "./frontend") },
    ],
  },
});
