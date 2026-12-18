import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

/**
 * The page handles a private key, so the built page allows only its own
 * scripts and styles, and network access only to Esplora (any HTTPS host,
 * since the user can pick their own, plus a local node for regtest). Dev
 * mode skips it: Vite's HMR needs inline scripts and websockets.
 */
const csp: Plugin = {
  name: "csp",
  apply: "build",
  transformIndexHtml: (html) =>
    html.replace(
      "<head>",
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src https: http://localhost:* http://127.0.0.1:*; base-uri 'none'; form-action 'none'" />`,
    ),
};

// Relative base: the build works from any path (GitHub Pages project site,
// a custom domain, or a local copy).
export default defineConfig({
  base: "./",
  plugins: [csp],
  resolve: {
    alias: {
      crypto: fileURLToPath(new URL("./src/crypto-shim.ts", import.meta.url)),
    },
  },
  build: { target: "es2022", sourcemap: true, chunkSizeWarningLimit: 2000 },
});
