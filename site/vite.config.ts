import tailwindcss from "@tailwindcss/vite";
import { createReadStream } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { htmlFiles as docsFiles, textFiles as docsTexts } from "./docs/outputs.ts";
import { licenses } from "./scripts/legal.ts";
import { pageFiles, siteMap } from "./src/page.ts";

const ROOT = import.meta.dirname;

const inSite = (file: string) => relative(ROOT, file);

/** Everything but the demo's frame is made in memory: the landing pages by src/page.ts, the documentation by docs/outputs.ts. */
const htmlFiles = () => new Map([...pageFiles(), ...docsFiles()]);

const textFiles = () => new Map([...docsTexts(), ["sitemap.xml", siteMap], ["licenses.txt", licenses]]);

const pages: Plugin = {
  name: "skyhand-pages",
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
        } else if (path && htmlFiles().has(`${path}/index.html`)) {
          response.writeHead(302, { location: `/${path}/` }).end();
        } else {
          const file = !path || path.endsWith("/") ? `${path}index.html` : path;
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
    const logos = ["skyhand.svg", "skyhand-32.png", "skyhand-256.png"].map((file) => [`/assets/logo/${file}`, file] as const);
    for (const [path, file] of [...logos, ["/favicon.svg", "skyhand.svg"] as const]) {
      server.middlewares.use(path, (_request, response) => {
        response.setHeader("content-type", file.endsWith(".svg") ? "image/svg+xml" : "image/png");
        createReadStream(new URL(`../assets/logo/${file}`, import.meta.url)).pipe(response);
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
      output: { comments: { legal: true, annotation: false, jsdoc: false } }, // GSAP's licence forbids removing its notice
      input: ["demo/index.html", ...[...htmlFiles().keys()].map((path) => join(ROOT, path))],
      // "use client" in the demo's libraries is for servers that render React.
      onwarn: (warning, warn) => warning.code !== "MODULE_LEVEL_DIRECTIVE" && warn(warning),
    },
  },
});
