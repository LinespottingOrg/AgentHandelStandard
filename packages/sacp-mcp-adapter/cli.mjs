#!/usr/bin/env node
import { callTool, listTools } from "./index.mjs";

const args = process.argv.slice(2);
function flag(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : "";
}
const url = flag("--url");
if (!url) {
  console.error("usage: node cli.mjs --url https://shop.example [--sandbox-key KEY] --list | --call TOOL --args JSON");
  process.exit(2);
}
const key = flag("--sandbox-key");
const headers = key ? { "X-SACP-Sandbox-Key": key, Authorization: "Bearer " + key } : {};
if (args.includes("--list")) {
  console.log(JSON.stringify(await listTools(url, headers), null, 2));
} else if (args.includes("--call")) {
  const name = flag("--call");
  const payload = flag("--args") ? JSON.parse(flag("--args")) : {};
  console.log(JSON.stringify(await callTool(url, name, payload, headers), null, 2));
} else {
  console.error("pass --list or --call");
  process.exit(2);
}
