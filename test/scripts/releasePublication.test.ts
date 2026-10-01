import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { z } from "zod";

const execFileFn = promisify(execFile);
const workflow = z
	.object({
		jobs: z.record(
			z.string(),
			z.object({
				steps: z.array(
					z.object({
						name: z.string(),
						run: z.string().optional(),
					}),
				),
			}),
		),
	})
	.parse(parse(await readFile(".github/workflows/release.yml", "utf8")));
const stepFn = (job: string, name: string) => {
	const script = workflow.jobs[job]?.steps.find((step) => step.name === name)?.run;
	if (!script) throw new Error(`Missing executable release step: ${job}/${name}`);
	return script;
};
let root: string;
const platforms = [
	"macos-arm64.dmg",
	"macos-arm64.zip",
	"windows-x64.exe",
	"windows-x64.zip",
	"linux-x64.AppImage",
	"linux-arm64.AppImage",
];
const assetsFn = (project: string) => [
	`${project}.serapack`,
	...platforms.map((platform) => `${project}-${platform}`),
];
const runFn = (job: string, name: string, tag: string, token = "test-token") =>
	execFileFn(
		"bash",
		[
			"-e",
			"-o",
			"pipefail",
			"-c",
			stepFn(job, name),
		],
		{
			cwd: root,
			env: {
				...process.env,
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
				SERAKKI_RELEASE_TAG: tag,
				GH_REPO:
					job === "publish_mini" ? "marek-hanzal/serakki-game" : "marek-hanzal/serakki",
				GH_TOKEN: token,
			},
		},
	);
const callFn = async () =>
	z
		.object({
			repo: z.string(),
			args: z.array(z.string()),
			files: z.record(z.string(), z.string()),
		})
		.parse(JSON.parse(await readFile(join(root, "gh-call.json"), "utf8")));

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-release-"));
	await mkdir(join(root, "bin"));
	await mkdir(join(root, "release"));
	await writeFile(
		join(root, "bin/gh"),
		`#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const files = Object.fromEntries(args.filter(arg => fs.existsSync(arg) && fs.statSync(arg).isFile()).map(arg => [arg, fs.readFileSync(arg, "utf8")]));
fs.writeFileSync("gh-call.json", JSON.stringify({repo: process.env.GH_REPO, args, files}));
`,
		{
			mode: 0o755,
		},
	);
	for (const project of [
		"serakki",
		"serakki-mini",
	]) {
		for (const asset of assetsFn(project)) {
			await writeFile(join(root, "release", asset), `immutable bytes: ${asset}`);
		}
	}
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("release publication boundary", () => {
	it("retains every game in the source release without a changelog", async () => {
		await runFn("publish_release", "Publish GitHub release", "v1.2.3");
		const call = await callFn();
		expect(call.repo).toBe("marek-hanzal/serakki");
		expect(Object.keys(call.files).sort()).toEqual(
			[
				...assetsFn("serakki"),
				...assetsFn("serakki-mini"),
			]
				.map((asset) => `release/${asset}`)
				.sort(),
		);
		expect(call.args).toContain("--verify-tag");
		expect(call.args).toContain("--latest");
	});

	it("uploads only Mini even when the staging directory also contains the main game", async () => {
		await writeFile(
			join(root, "release/serakki-mini-dlc-linux-x64.AppImage"),
			"private game with a similar prefix",
		);
		await runFn("publish_mini", "Publish Mini GitHub release", "v1.2.3");
		const call = await callFn();
		expect(call.repo).toBe("marek-hanzal/serakki-game");
		expect(call.files).toEqual(
			Object.fromEntries(
				assetsFn("serakki-mini").map((asset) => [
					`release/${asset}`,
					`immutable bytes: ${asset}`,
				]),
			),
		);
		expect(call.args).toContain("--latest");
		expect(call.args).not.toContain("--verify-tag");
		expect(call.args).not.toContain("--target");
	});

	it("keeps prereleases in the source repository without requiring a public token", async () => {
		await runFn("publish_release", "Publish GitHub release", "v1.2.3-dev.1");
		const call = await callFn();
		expect(call.args).toContain("--prerelease");
		expect(call.args).toContain("--latest=false");
		await rm(join(root, "gh-call.json"));
		await runFn("publish_mini", "Publish Mini GitHub release", "v1.2.3-dev.1", "");
		await expect(readFile(join(root, "gh-call.json"))).rejects.toThrow();
	});

	it("rejects public publication without a complete Mini distribution or token", async () => {
		await expect(
			runFn("publish_mini", "Publish Mini GitHub release", "v1.2.3", ""),
		).rejects.toThrow("SERAKKI_GAME_RELEASE_TOKEN");
		await rm(join(root, "release/serakki-mini-linux-arm64.AppImage"));
		await expect(
			runFn("publish_mini", "Publish Mini GitHub release", "v1.2.3"),
		).rejects.toThrow();
		await expect(readFile(join(root, "gh-call.json"))).rejects.toThrow();
	});
});
