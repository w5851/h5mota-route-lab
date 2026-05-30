#!/usr/bin/env node

import { createServer } from "node:http";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";

const args = parseArgs(process.argv.slice(2));
const root = resolve(args.root ?? "examples/h5mota/AnonStory/runtime");
const startPort = Number.parseInt(args.port ?? "1055", 10);

if (!Number.isFinite(startPort) || startPort <= 0) {
  throw new Error(`Invalid --port: ${args.port}`);
}
if (!existsSync(join(root, "index.html")) || !existsSync(join(root, "project"))) {
  throw new Error(`Runtime root does not look like a H5Mota project: ${root}`);
}

let port = startPort;
let server = createServer(handleRequest);
server.on("error", error => {
  if (error && error.code === "EADDRINUSE") {
    console.log(`${port} port is in use; trying ${port + 1}`);
    port += 1;
    server = createServer(handleRequest);
    server.on("error", event => {
      throw event;
    });
    server.listen(port, "127.0.0.1");
    return;
  }
  throw error;
});
server.on("listening", () => {
  console.log(`H5Mota server root: ${root}`);
  console.log(`Game:   http://127.0.0.1:${port}/`);
  console.log(`Editor: http://127.0.0.1:${port}/editor.html`);
});
server.listen(port, "127.0.0.1");

async function handleRequest(req, res) {
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);
    if (req.method === "GET") {
      await handleGet(url, res);
      return;
    }
    if (req.method === "POST") {
      await handlePost(url, req, res);
      return;
    }
    res.writeHead(405);
    res.end("method not allowed");
  } catch (error) {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end(error instanceof Error ? error.message : String(error));
  }
}

async function handleGet(url, res) {
  if (url.pathname === "/__all_floors__.js") {
    const ids = (url.searchParams.get("id") ?? "").split(",").filter(Boolean);
    const content = await Promise.all(ids.map(id => readText(joinSafe(`project/floors/${id}.js`))));
    sendText(res, content.join("\n"), "text/javascript");
    return;
  }
  if (url.pathname === "/__all_animates__") {
    const ids = (url.searchParams.get("id") ?? "").split(",").filter(Boolean);
    const content = await Promise.all(ids.map(async id => {
      const path = joinSafe(`project/animates/${id}.animate`);
      return existsSync(path) ? readText(path) : "";
    }));
    sendText(res, content.join("@@@~~~###~~~@@@"), "text/plain");
    return;
  }
  if (url.pathname === "/favicon.ico") {
    sendText(res, "", "text/plain");
    return;
  }

  let filePath = decodeURIComponent(url.pathname);
  if (filePath === "/") filePath = "/index.html";
  const resolved = joinSafe(filePath.slice(1));
  let info;
  try {
    info = await stat(resolved);
  } catch {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  const finalPath = info.isDirectory() ? joinSafe(filePath.slice(1), "index.html") : resolved;
  res.writeHead(200, {
    "content-type": mimeType(finalPath),
    "cache-control": "no-cache, no-store, must-revalidate",
    pragma: "no-cache",
    expires: "0"
  });
  createReadStream(finalPath).pipe(res);
}

async function handlePost(url, req, res) {
  const body = await readBody(req);
  const params = new URLSearchParams(body);
  if (url.pathname === "/readFile") {
    const path = joinSafe(params.get("name") ?? "");
    const type = params.get("type") ?? "base64";
    const data = await readFile(path);
    sendText(res, type === "utf8" ? data.toString("utf8") : data.toString("base64"), "text/plain");
    return;
  }
  if (url.pathname === "/writeFile") {
    const path = joinSafe(params.get("name") ?? "");
    const type = params.get("type") ?? "base64";
    const value = params.get("value") ?? "";
    const data = type === "utf8" ? Buffer.from(value, "utf8") : Buffer.from(value, "base64");
    await writeFile(path, data);
    sendText(res, String(data.length), "text/plain");
    return;
  }
  if (url.pathname === "/writeMultiFiles") {
    const names = (params.get("name") ?? "").split(";").filter(Boolean);
    const values = (params.get("value") ?? "").split(";");
    let written = 0;
    for (let index = 0; index < names.length && index < values.length; index += 1) {
      const data = Buffer.from(values[index] ?? "", "base64");
      await writeFile(joinSafe(names[index] ?? ""), data);
      written += data.length;
    }
    sendText(res, String(written), "text/plain");
    return;
  }
  if (url.pathname === "/listFile") {
    const dir = joinSafe(params.get("name") ?? "");
    const files = (await readdir(dir, { withFileTypes: true }))
      .filter(entry => entry.isFile())
      .map(entry => entry.name);
    sendText(res, JSON.stringify(files), "application/json");
    return;
  }
  if (url.pathname === "/makeDir") {
    await mkdir(joinSafe(params.get("name") ?? ""), { recursive: true });
    sendText(res, "Success", "text/plain");
    return;
  }
  if (url.pathname === "/moveFile") {
    await rename(joinSafe(params.get("src") ?? ""), joinSafe(params.get("dest") ?? ""));
    sendText(res, "Success", "text/plain");
    return;
  }
  if (url.pathname === "/deleteFile") {
    await rm(joinSafe(params.get("name") ?? ""), { recursive: true, force: true });
    sendText(res, "Success", "text/plain");
    return;
  }
  if (url.pathname === "/games/upload.php") {
    sendText(res, "", "text/plain");
    return;
  }
  res.writeHead(404);
  res.end("not found");
}

function joinSafe(...parts) {
  const path = resolve(root, ...parts);
  if (path !== root && !path.startsWith(root + sep)) {
    throw new Error(`Path escapes runtime root: ${parts.join("/")}`);
  }
  return path;
}

async function readText(path) {
  return readFile(path, "utf8");
}

function sendText(res, body, contentType) {
  res.writeHead(200, {
    "content-type": `${contentType}; charset=utf-8`,
    "cache-control": "no-cache, no-store, must-revalidate"
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", chunk => {
      body += chunk;
    });
    req.on("end", () => resolveBody(body));
    req.on("error", reject);
  });
}

function mimeType(path) {
  const types = {
    ".animate": "text/plain",
    ".css": "text/css",
    ".gif": "image/gif",
    ".html": "text/html",
    ".jpg": "image/jpeg",
    ".js": "text/javascript",
    ".json": "application/json",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".ttf": "font/ttf",
    ".wav": "audio/wav"
  };
  return types[extname(path).toLowerCase()] ?? "application/octet-stream";
}

function parseArgs(input) {
  const out = {};
  for (let index = 0; index < input.length; index += 1) {
    const key = input[index];
    const value = input[index + 1];
    if (key === "--root" || key === "--port") {
      if (!value) throw new Error(`Missing value for ${key}`);
      out[key.slice(2)] = value;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${key}`);
  }
  return out;
}
