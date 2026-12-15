/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import { createHash } from "node:crypto";
import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { execSync } from "node:child_process";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
/** short commit hash, so two builds of the same version can be told apart */
function commit(): string {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

/** Every file under public/, as served paths. */
function publicFiles(dir = "public"): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...publicFiles(p));
    else out.push(relative("public", p).replace(/\\/g, "/"));
  }
  return out;
}

// Writes sw.js after the build with the full file list baked in, so the game works offline.
// The cache name hashes that list, so a new deploy swaps the cache in one go.
function serviceWorker(): Plugin {
  return {
    name: "kindlewood-sw",
    apply: "build",
    generateBundle(_, bundle) {
      const files = [...new Set(["./", "index.html", ...Object.keys(bundle), ...publicFiles()])].filter((f) => f !== "sw.js");
      const template = readFileSync("src/sw.js", "utf8");
      const hash = createHash("sha256").update(template);
      for (const [name, chunk] of Object.entries(bundle)) hash.update(name + ("code" in chunk ? chunk.code : String(chunk.source)));
      for (const f of publicFiles()) hash.update(f + readFileSync(join("public", f)).length);
      const version = hash.digest("hex").slice(0, 12);
      const src = template
        .replace("__VERSION__", version)
        .replace("__FILES__", JSON.stringify(files.map((f) => (f === "./" ? f : `./${f}`))));
      this.emitFile({ type: "asset", fileName: "sw.js", source: src });
    },
  };
}

// relative base so the build works from any subpath (GitHub Pages, Netlify)
export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __APP_COMMIT__: JSON.stringify(commit()) },
  build: { target: "es2022" },
  // bundle these up front, or the dev server reloads the page the first time it finds them
  optimizeDeps: { include: ["break_infinity.js", "zod"] },
  plugins: [serviceWorker()],
  test: { include: ["tests/**/*.test.ts"] },
});
