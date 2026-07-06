#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

function parseArgs(argv) {
  const out = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    const value = argv[index + 1];
    if (!value) throw new Error(`Missing value for ${key}`);
    if (key === "--checkpoint") out.checkpoint = value;
    else if (key === "--out") out.out = value;
    else throw new Error(`Unknown argument ${key}`);
    index += 1;
  }
  if (!out.checkpoint || !out.out) {
    throw new Error("Usage: node tools/pokemon-demo-build-save.mjs --checkpoint <checkpoint.json> --out <file.h5save>");
  }
  return out;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const checkpoint = JSON.parse(await readFile(options.checkpoint, "utf8"));
  if (!checkpoint.data) throw new Error(`No save data found in ${options.checkpoint}`);
  const save = {
    name: checkpoint.towerId ?? "pokemon_demo",
    version: checkpoint.data.version,
    data: checkpoint.data
  };
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(save)}\n`, "utf8");
  console.log(`wrote ${options.out}`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
