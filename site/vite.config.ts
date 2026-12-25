import tailwindcss from "@tailwindcss/vite";
import { createReadStream } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import { renderDocs } from "./src/docs.ts";
import { renderPage } from "./src/page.ts";

const PAGES = new Map([
  ["/index.html", () => renderPage("en")],
  ["/vi/index.html", () => renderPage("vi")],
  ["/docs/index.html", () => renderDocs("en")],
  ["/vi/docs/index.html", () => renderDocs("vi")],
]);

/** Fills the HTML files at build time, so the page reads without JavaScript. */
const pages: Plugin = {
  name: "skyhand-pages",
  transformIndexHtml: {
    order: "pre", // Vite then hashes the assets that the markup names
    handler: (html, { path }) => PAGES.get(path)?.() ?? html,
  },
};

/**
 * The logo lives outside site/. A build follows the path there; the dev server cannot.
 * /favicon.svg is what the demo's app window asks for in development, where its base is "/".
 */
const logo: Plugin = {
  name: "skyhand-logo",
  configureServer(server) {
    for (const path of ["/assets/logo/skyhand.svg", "/favicon.svg"]) {
      server.middlewares.use(path, (_request, response) => {
        response.setHeader("content-type", "image/svg+xml");
        createReadStream(new URL("../assets/logo/skyhand.svg", import.meta.url)).pipe(response);
      });
    }
  },
};

export default defineConfig({
  base: "./", // works under any path, such as a project page
  plugins: [pages, logo, tailwindcss()],
  server: { fs: { allow: [".."] } }, // the orb and the logo live outside site/
  build: {
    assetsInlineLimit: 0, // the page's CSP allows no data: URLs
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: ["index.html", "vi/index.html", "docs/index.html", "vi/docs/index.html", "demo/index.html"],
      // "use client" in the demo's libraries is for servers that render React.
      onwarn: (warning, warn) => warning.code !== "MODULE_LEVEL_DIRECTIVE" && warn(warning),
    },
  },
});
