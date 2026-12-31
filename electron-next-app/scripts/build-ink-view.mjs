import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

await build({
  entryPoints: [path.join(root, "app/lib/ink/outputView.ts")],
  outfile: path.join(root, "public/ink-view.js"),
  bundle: true,
  minify: true,
  format: "iife",
  target: "chrome120",
  logLevel: "warning",
});
