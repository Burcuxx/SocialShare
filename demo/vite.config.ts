import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The demo reuses the real app's styles, dictionaries and presentational
// components from ../src; only data and actions are replaced with mocks.
export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: {
    alias: [{ find: /^@\//, replacement: path.resolve(import.meta.dirname, "../src") + "/" }],
    dedupe: ["react", "react-dom"],
  },
  server: { fs: { allow: [".."] } },
});
