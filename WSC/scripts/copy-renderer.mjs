import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const srcDir = join(process.cwd(), "src", "renderer");
const outDir = join(process.cwd(), "dist", "renderer");

mkdirSync(outDir, { recursive: true });

for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
  if (!entry.isFile() || entry.name.endsWith(".ts")) {
    continue;
  }

  copyFileSync(join(srcDir, entry.name), join(outDir, entry.name));
}
