import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  define: {
    // Only the dedicated preview branch on Vercel (or an explicit local run).
    // No browser URL or stored preference can enable the demo in a live build.
    'import.meta.env.SEAPILOT_APPLE_DEMO': JSON.stringify(
      process.env.VERCEL_ENV === 'preview'
        ? process.env.VERCEL_GIT_COMMIT_REF === 'codex/preversion-apple-design'
        : !process.env.VERCEL_ENV && process.env.SEAPILOT_APPLE_DEMO === '1',
    ),
  },
  build: {
    rollupOptions: {
      input: {
        application: fileURLToPath(new URL("./index.html", import.meta.url)),
        projectsPreview: fileURLToPath(
          new URL("./previews/projects.html", import.meta.url),
        ),
        projectsBillingPreview: fileURLToPath(
          new URL("./preview/projects/index.html", import.meta.url),
        ),
      },
    },
  },
  test: {
    exclude: [...configDefaults.exclude, "e2e/**"],
    environment: "jsdom",
    globals: true,
    maxWorkers: 4,
    pool: "threads",
    setupFiles: "./src/test/setup.ts",
    // The Planning cockpit renders a large day-by-day accessibility tree. Give
    // full-suite workers enough headroom when several jsdom files run together.
    testTimeout: 20_000,
  },
});
