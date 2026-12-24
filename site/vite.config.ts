import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { renderPage } from "./src/page.ts";

/** Fills both HTML files at build time, so the page reads without JavaScript. */
const pages: Plugin = {
  name: "skyhand-pages",
  transformIndexHtml: {
    order: "pre", // Vite then hashes the assets that the markup names
    handler: (_html, { path }) => renderPage(path.startsWith("/en/") ? "en" : "vi"),
  },
};

export default defineConfig({
  base: "./", // works under any path, such as a project page
  plugins: [pages, tailwindcss()],
  server: { fs: { allow: [".."] } }, // the orb and the logo live outside site/
  build: {
    assetsInlineLimit: 0, // the page's CSP allows no data: URLs
    modulePreload: { polyfill: false },
    rollupOptions: { input: ["index.html", "en/index.html"] },
  },
});
