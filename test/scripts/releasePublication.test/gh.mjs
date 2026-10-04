#!/usr/bin/env node
import { createHash } from "node:crypto";
import fs from "node:fs";
import { basename, join } from "node:path";

const args = process.argv.slice(2);
const repo = process.env.GH_REPO;
const state = JSON.parse(fs.readFileSync("state.json", "utf8"));
fs.appendFileSync(
	"calls.jsonl",
	`${JSON.stringify({
		repo,
		args,
	})}\n`,
);
const saveFn = () => fs.writeFileSync("state.json", JSON.stringify(state));
const failFn = (message) => {
	console.error(message);
	process.exit(1);
};
const optionFn = (name) => args[args.indexOf(name) + 1];
const release = state.releases[repo];

if (args[0] === "api") {
	if (args[1] === `repos/${repo}` && optionFn("--jq") === ".default_branch") {
		console.log("public-main");
		process.exit(0);
	}
	if (!release) failFn("HTTP 404: release does not exist");
	const endpoint = args.at(-1);
	const taggedEndpoint = `repos/${repo}/releases/tags/${process.env.SERAKKI_RELEASE_TAG}`;
	if (endpoint === taggedEndpoint && release.draft)
		failFn("HTTP 404: the tag endpoint excludes unpublished drafts");
	if (args.includes("DELETE")) {
		if (!release.draft) failFn("Cannot delete a published fixture asset");
		if (state.failDeleteAfter === 0) {
			delete state.failDeleteAfter;
			saveFn();
			failFn("Connection lost during handoff deletion");
		}
		if (state.failDeleteAfter !== undefined) state.failDeleteAfter -= 1;
		const id = Number(args.at(-1).split("/").at(-1));
		release.assets = release.assets.filter((asset) => asset.id !== id);
		saveFn();
		process.exit(0);
	}
	if (endpoint !== taggedEndpoint && endpoint !== `repos/${repo}/releases/123`)
		failFn(`Unexpected release API endpoint: ${endpoint}`);
	console.log(
		JSON.stringify({
			...release,
			name: release.title,
		}),
	);
} else if (args[0] === "release" && args[1] === "view") {
	if (!release) failFn("HTTP 404: release does not exist");
	if (optionFn("--jq") === ".databaseId") {
		console.log(123);
		process.exit(0);
	}
	console.log(
		args.includes("--jq")
			? release.draft
			: JSON.stringify({
					isDraft: release.draft,
					name: release.title,
				}),
	);
} else if (args[0] === "release" && args[1] === "create") {
	if (release) failFn("Release already exists");
	state.releases[repo] = {
		draft: args.includes("--draft"),
		title: optionFn("--title"),
		body: fs.readFileSync(optionFn("--notes-file"), "utf8"),
		assets: [],
	};
	saveFn();
} else if (args[0] === "release" && args[1] === "edit") {
	if (!release) failFn("Release does not exist");
	if (args.includes("--draft")) release.draft = true;
	if (args.includes("--draft=false")) release.draft = false;
	if (args.includes("--title")) release.title = optionFn("--title");
	if (args.includes("--notes-file"))
		release.body = fs.readFileSync(optionFn("--notes-file"), "utf8");
	saveFn();
	if (!release.draft && state.losePublishResponse) {
		delete state.losePublishResponse;
		saveFn();
		failFn("Connection lost after publication");
	}
} else if (args[0] === "release" && args[1] === "upload") {
	if (!release) failFn("Release does not exist");
	let uploaded = 0;
	for (const file of args.slice(3).filter((arg) => arg !== "--clobber")) {
		if (state.failUploadAfter === uploaded) {
			delete state.failUploadAfter;
			saveFn();
			failFn("Connection lost during upload");
		}
		const name = basename(file);
		if (release.assets.some((asset) => asset.name === name) && !args.includes("--clobber")) {
			failFn("Asset already exists");
		}
		const bytes = fs.readFileSync(file, "utf8");
		release.assets = release.assets.filter((asset) => asset.name !== name);
		release.assets.push({
			id: Number.parseInt(createHash("sha256").update(name).digest("hex").slice(0, 12), 16),
			name,
			bytes,
			size: Buffer.byteLength(bytes),
			digest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
			state: "uploaded",
		});
		if (state.corruptUpload) release.assets.at(-1).digest = "sha256:corrupted";
		uploaded += 1;
		saveFn();
	}
} else if (args[0] === "release" && args[1] === "download") {
	if (!release) failFn("Release does not exist");
	const names = args.flatMap((arg, index) =>
		arg === "--pattern"
			? [
					args[index + 1],
				]
			: [],
	);
	const directory = optionFn("--dir");
	fs.mkdirSync(directory, {
		recursive: true,
	});
	for (const asset of release.assets.filter((asset) => names.includes(asset.name))) {
		fs.writeFileSync(join(directory, asset.name), asset.bytes);
	}
} else {
	failFn(`Unexpected gh command: ${args.join(" ")}`);
}
