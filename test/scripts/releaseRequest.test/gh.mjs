#!/usr/bin/env node
import fs from "node:fs";
const args = process.argv.slice(2);
fs.appendFileSync(".mock/calls.jsonl", `${JSON.stringify(args)}\n`);
console.error("Local release must not invoke GitHub.");
process.exit(1);
