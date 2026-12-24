import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";

export async function loadClassicScript(url) {
  const source = await readFile(url, "utf8");
  runInThisContext(source, { filename: fileURLToPath(url) });
}
