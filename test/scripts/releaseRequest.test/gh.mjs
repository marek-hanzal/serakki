#!/usr/bin/env node
import fs from "node:fs";

const args = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(".mock/state.json", "utf8"));
fs.appendFileSync(".mock/calls.jsonl", `${JSON.stringify(args)}\n`);
if (args[0] === "run" && args[1] === "watch") {
	if (state.watchExit) {
		console.error("Hosted release failed.");
		process.exit(state.watchExit);
	}
	process.exit(0);
}
if (
	args[0] !== "api" ||
	!args.includes("repos/marek-hanzal/serakki/actions/workflows/release.yml/dispatches")
) {
	console.error(`Unexpected gh command: ${args.join(" ")}`);
	process.exit(1);
}
if (state.dispatchFails) {
	console.error("Workflow dispatch failed.");
	process.exit(1);
}
console.log("999");
