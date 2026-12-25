import tailwindcss from "@tailwindcss/vite";
import { createReadStream } from "node:fs";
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

/** The logo lives outside site/. A build follows the path there; the dev server cannot. */
const logo: Plugin = {
  name: "skyhand-logo",
  configureServer(server) {
    server.middlewares.use("/assets/logo/skyhand.svg", (_request, response) => {
      response.setHeader("content-type", "image/svg+xml");
      createReadStream(new URL("../assets/logo/skyhand.svg", import.meta.url)).pipe(response);
    });
  },
};

export default defineConfig({
  base: "./", // works under any path, such as a project page
  plugins: [pages, logo, tailwindcss()],
  server: { fs: { allow: [".."] } }, // the orb and the logo live outside site/
  build: {
    assetsInlineLimit: 0, // the page's CSP allows no data: URLs
    modulePreload: { polyfill: false },
    rollupOptions: { input: ["index.html", "en/index.html"] },
  },
});
