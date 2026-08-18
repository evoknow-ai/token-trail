import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const errors = [];
const required = [
  "manifest.json", "core.js", "background.js", "content.js",
  "popup.html", "popup.css", "popup.js",
  "dashboard.html", "dashboard.css", "dashboard.js",
  "assets/icon-16.png", "assets/icon-32.png", "assets/icon-48.png", "assets/icon-128.png"
];

if (manifest.manifest_version !== 3) errors.push("manifest_version must be 3");
if (manifest.version !== "0.1.0") errors.push("manifest version must match 0.1.0");
if ((manifest.host_permissions || []).some((permission) => permission.includes("<all_urls>") || permission.includes("://*/*"))) errors.push("broad host permission detected");
required.forEach((file) => { if (!fs.existsSync(path.join(root, file))) errors.push(`missing ${file}`); });

for (const file of ["core.js", "background.js", "content.js", "popup.js", "dashboard.js"]) {
  const result = spawnSync(process.execPath, ["--check", path.join(root, file)], { encoding: "utf8" });
  if (result.status !== 0) errors.push(`${file}: ${result.stderr.trim()}`);
}

for (const htmlFile of ["popup.html", "dashboard.html"]) {
  const html = fs.readFileSync(path.join(root, htmlFile), "utf8");
  for (const source of [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1])) {
    if (/^(https?:|#)/.test(source)) continue;
    if (!fs.existsSync(path.join(root, source))) errors.push(`${htmlFile} references missing ${source}`);
  }
}

if (errors.length) {
  console.error(`TokenTrail validation failed:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

console.log(`TokenTrail ${manifest.version} validated: ${required.length} runtime files, exact-domain permissions, JavaScript syntax clean.`);
