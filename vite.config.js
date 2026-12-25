import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
const apiProxy = {
  "/api": {
    target: "https://vidyaneer.onvoroa.com",
    changeOrigin: true,
    secure: true,
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5000,
    allowedHosts: true,
    proxy: apiProxy,
  },
  preview: { proxy: apiProxy },
  publicDir: "public",
  assetsInclude: ["**/*.json", "json/**/*", "**/*.png", "**/*.jpg", "**/*.jpeg", "**/*.gif", "**/*.webp", "**/*.svg"],
});
