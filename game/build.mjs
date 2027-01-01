// Build main.js from main.ts using Node's built-in type stripping (Node 22.13+).
// No dependencies, no network.
import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const src = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
const js = stripTypeScriptTypes(src);
writeFileSync(new URL("./main.js", import.meta.url), js);
console.log("Built main.js from main.ts (" + js.length + " bytes)");
