import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `--mode claude` builds the app for local mode: AI calls go to server/local-ai-server.mjs
// (Claude Code or Codex + local Whisper). See LOCAL_SETUP.md.
// `--mode web` builds a plain static website (for Netlify and similar hosts), with API keys
// in Settings.
export default defineConfig(({ mode }) => {
  return {
    plugins: [react()],
    // Local mode also builds the page that shows scorecards on a phone (server/phone-review.mjs).
    build: mode === "claude" ? { rollupOptions: { input: ["index.html", "scorecards.html"] } } : undefined,
    server: {
      host: "127.0.0.1",
      // In `npm run dev:local`, send /api calls to the local AI server.
      proxy: mode === "claude" ? { "/api": { target: "http://127.0.0.1:5180", changeOrigin: false } } : undefined,
    },
  };
});
