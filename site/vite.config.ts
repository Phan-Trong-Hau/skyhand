import tailwindcss from "@tailwindcss/vite";
import { createReadStream } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig, type Plugin } from "vite";
import type { Lang } from "./src/copy.ts";
import { htmlFiles, textFiles } from "./docs/outputs.ts";
import { renderPage } from "./src/page.ts";

const ROOT = import.meta.dirname;
const landing = new Map<string, Lang>([["/index.html", "en"], ["/vi/index.html", "vi"]]);

/** Fills both HTML files at build time, so the page reads without JavaScript. */
const pages: Plugin = {
  name: "skyhand-pages",
  transformIndexHtml: {
    order: "pre", // Vite then hashes the assets that the markup names
    handler: (html, { path }) => (landing.has(path) ? renderPage(landing.get(path)!) : html),
  },
};

const inSite = (file: string) => relative(ROOT, file);

/** The documentation is made from docs/en and docs/vi, without a file for each page: see docs/README.md. */
const docs: Plugin = {
  name: "skyhand-docs",
  resolveId: (id) => (htmlFiles().has(inSite(id)) ? id : null),
  load: (id) => (id.endsWith(".html") ? htmlFiles().get(inSite(id))?.() : null),
  generateBundle() {
    for (const [fileName, source] of textFiles()) this.emitFile({ type: "asset", fileName, source: source() });
  },
  configureServer(server) {
    const folder = join(ROOT, "docs");
    server.watcher.add(folder);
    server.watcher.on("all", (_event, file) => {
      if (file.startsWith(folder) && file.endsWith(".md")) server.ws.send({ type: "full-reload" });
    });
    server.middlewares.use(async (request, response, next) => {
      try {
        const path = request.url!.split("?")[0]!.slice(1);
        const text = textFiles().get(path);
        if (text) {
          response.setHeader("content-type", `${path.endsWith(".json") ? "application/json" : "text/plain"}; charset=utf-8`);
          response.end(text());
        } else if (htmlFiles().has(`${path}/index.html`)) {
          response.writeHead(302, { location: `/${path}/` }).end();
        } else {
          const file = path.endsWith("/") ? `${path}index.html` : path;
          const html = htmlFiles().get(file);
          if (!html) return next();
          response.setHeader("content-type", "text/html");
          response.end(await server.transformIndexHtml(`/${file}`, html(), request.originalUrl));
        }
      } catch (error) {
        next(error); // Vite shows it over the page
      }
    });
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
  plugins: [pages, docs, logo, tailwindcss()],
  server: { fs: { allow: [".."] } }, // the orb and the logo live outside site/
  build: {
    assetsInlineLimit: 0, // the page's CSP allows no data: URLs
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: ["index.html", "vi/index.html", "demo/index.html", ...[...htmlFiles().keys()].map((path) => join(ROOT, path))],
      // "use client" in the demo's libraries is for servers that render React.
      onwarn: (warning, warn) => warning.code !== "MODULE_LEVEL_DIRECTIVE" && warn(warning),
    },
  },
});
