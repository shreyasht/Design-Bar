import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import electron from "vite-plugin-electron/simple";

// `--mode web` builds a plain static website (for Netlify and similar hosts)
// without the Electron main and preload processes. Storage then falls back to
// the browser's IndexedDB (see src/shared/lib/storage/browserStorage.ts).
// `--mode claude` is the same web build in local mode: AI calls go to
// server/local-ai-server.mjs (Claude Code + local Whisper). See LOCAL_SETUP.md.
export default defineConfig(({ mode }) => {
  const isWeb = mode === "web" || mode === "claude";
  return {
    plugins: [
      react(),
      ...(isWeb
        ? []
        : [
            electron({
              main: {
                entry: "electron/main.ts",
              },
              preload: {
                input: "electron/preload.ts",
              },
            }),
          ]),
    ],
    // Local mode also builds the page that shows scorecards on a phone (server/phone-review.mjs).
    build: mode === "claude" ? { rollupOptions: { input: ["index.html", "scorecards.html"] } } : undefined,
    server: {
      host: "127.0.0.1",
      // In `npm run dev:local`, send /api calls to the local AI server.
      proxy: mode === "claude" ? { "/api": { target: "http://127.0.0.1:5180", changeOrigin: false } } : undefined,
    },
  };
});
