import { defineConfig } from "@playwright/test";

// Runs against a QA build on its own port, in a fresh browser profile each test, so it never
// touches the save in the dev server's storage. Uses the installed Edge: no browser download.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  workers: 2,
  use: {
    baseURL: "http://localhost:5232",
    channel: "msedge",
    serviceWorkers: "block",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: "npx vite build --mode qa --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 5232 --strictPort --bypass-lock",
    url: "http://localhost:5232",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
