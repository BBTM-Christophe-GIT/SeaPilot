import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import type { Connect } from "vite";
import regulatoryPdf from "./api/regulatory-pdf";

// Use the same public PDF endpoint when Vercel functions are absent locally.
function serveRegulatoryPdf({ middlewares }: { middlewares: Connect.Server }) {
  middlewares.use("/api/regulatory-pdf", async (req, res, next) => {
    try {
      const request = new Request(new URL(req.url || "/", "http://localhost"), { method: req.method });
      const response = await regulatoryPdf.fetch(request);
      const bytes = await response.bytes();
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(bytes);
    } catch (error) {
      next(error);
    }
  });
}

export default defineConfig({
  plugins: [react(), {
    name: "regulatory-pdf",
    configureServer: serveRegulatoryPdf,
    configurePreviewServer: serveRegulatoryPdf,
  }],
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
