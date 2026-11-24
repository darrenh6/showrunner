import { defineConfig, loadEnv } from "vite";
import preact from "@preact/preset-vite";

// served under /live/ (VITE_BASE overrides, match the worker's BASE_PATH)
// dev proxies api, auth and login to wrangler dev on 8787
export default defineConfig(({ mode }) => {
  const base = loadEnv(mode, ".", "VITE_").VITE_BASE ?? "/live/";
  return {
    base,
    plugins: [preact()],
    server: {
      proxy: {
        [`^${base}(t|auth|api|login)(/|$)`]: { target: "http://localhost:8787", ws: true },
      },
    },
  };
});
