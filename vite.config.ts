import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Builds the page that server/local-ai-server.mjs serves. See LOCAL_SETUP.md.
export default defineConfig({
  plugins: [react()],
  // scorecards.html is the page that shows scorecards on a phone (server/phone-review.mjs).
  build: { rollupOptions: { input: ["index.html", "scorecards.html"] } },
  server: {
    host: "127.0.0.1",
    // In `npm run dev:local`, send /api calls to the local AI server.
    proxy: { "/api": { target: "http://127.0.0.1:5180", changeOrigin: false } },
  },
});
