#!/usr/bin/env node
/*
  Keeps brand/index.html honest.

  Reads brand/prototypes.js, then checks both directions:
    - every file named in the manifest exists;
    - every brand/*.html page (except index.html) appears in the manifest.

  Run from anywhere:
    node brand/check-index.mjs
*/
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const brandDir = dirname(fileURLToPath(import.meta.url));
const manifestPath = join(brandDir, "prototypes.js");
const problems = [];

let source;
try {
  source = readFileSync(manifestPath, "utf8");
} catch (error) {
  console.error("FAIL cannot read brand/prototypes.js: " + error.message);
  console.error("  expected the manifest at " + manifestPath);
  process.exit(1);
}

const sandbox = { window: {} };
try {
  vm.runInNewContext(source, sandbox, { filename: "brand/prototypes.js", timeout: 1000 });
} catch (error) {
  console.error("FAIL cannot evaluate brand/prototypes.js: " + error.message);
  process.exit(1);
}

const manifest = sandbox.window.PROTOTYPES;
if (!Array.isArray(manifest)) {
  console.error("FAIL brand/prototypes.js must set window.PROTOTYPES to an array.");
  process.exit(1);
}

if (manifest.length === 0) {
  problems.push("manifest is empty (window.PROTOTYPES = [])");
}

const allowedKinds = new Set(["map", "transcript", "control", "loader", "mark"]);
const seen = new Set();

manifest.forEach((entry, index) => {
  const label = "entry " + (index + 1);

  if (!entry || typeof entry !== "object") {
    problems.push(label + ": not an object");
    return;
  }

  ["file", "title", "blurb", "kind"].forEach((field) => {
    if (typeof entry[field] !== "string" || entry[field].trim() === "") {
      problems.push(label + ': missing or empty "' + field + '"');
    }
  });

  if (!Array.isArray(entry.tags) || entry.tags.some((tag) => typeof tag !== "string" || tag.trim() === "")) {
    problems.push(label + ': "tags" must be an array of non-empty strings');
  }

  if (typeof entry.kind === "string" && !allowedKinds.has(entry.kind)) {
    problems.push(label + ': unknown kind "' + entry.kind + '" (expected map, transcript, control, loader or mark)');
  }

  if (typeof entry.file !== "string" || entry.file.trim() === "") return;

  if (entry.file === "index.html") {
    problems.push(label + ": must not list index.html itself");
  }

  if (seen.has(entry.file)) {
    problems.push("duplicate manifest entry: " + entry.file);
    return;
  }
  seen.add(entry.file);

  const fullPath = join(brandDir, entry.file);
  if (!existsSync(fullPath) || !statSync(fullPath).isFile()) {
    problems.push("manifest file does not exist: brand/" + entry.file);
    return;
  }

  if (!entry.file.endsWith(".html")) {
    problems.push("manifest entry is not an .html page: " + entry.file);
  }
});

const pages = readdirSync(brandDir)
  .filter((name) => name.toLowerCase().endsWith(".html") && name.toLowerCase() !== "index.html")
  .sort();

pages.forEach((page) => {
  if (!seen.has(page)) {
    problems.push("brand page missing from manifest: brand/" + page);
  }
});

if (problems.length > 0) {
  console.error("FAIL brand/prototypes.js is out of sync:");
  problems.forEach((problem) => console.error("  - " + problem));
  console.error(problems.length + (problems.length === 1 ? " problem." : " problems."));
  process.exit(1);
}

console.log("OK " + manifest.length + " prototypes: manifest matches brand/*.html.");
