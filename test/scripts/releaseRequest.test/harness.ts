import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

const execFileFn = promisify(execFile);
export const changelog = "Release notes with `AVIF`, literal $HOME and český text.\n";
export const projectPaths = [
	"game/serakki-mini/project.json",
	"game/serakki/project.json",
	"game/third-game/project.json",
];
export const versionPaths = [
	"package.json",
	"package-lock.json",
	...projectPaths,
];
export const untouchedProjects = [
	"game/local-only/project.json",
	"game/third-game/nested/project.json",
];

export const createReleaseRequestHarnessFn = async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-release-request-"));
	const gitFn = (...args: string[]) =>
		execFileFn("git", args, {
			cwd: root,
		});
	for (const folder of [
		"bin",
		".mock",
		"changelog",
	])
		await mkdir(join(root, folder));
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	await copyFile(resolve("test/scripts/releaseRequest.test/gh.mjs"), join(root, "bin/gh"));
	await chmod(join(root, "bin/gh"), 0o755);
	const realArgc = (
		await execFileFn("which", [
			"argc",
		])
	).stdout.trim();
	await writeFile(
		join(root, "bin/argc"),
		`#!/usr/bin/env node
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const args = process.argv.slice(2);
if (args[0] === "--argc-eval") {
  const result = spawnSync(${JSON.stringify(realArgc)}, args, { stdio: ["inherit", "pipe", "inherit"], encoding: "utf8" });
  // Version and tag scenarios isolate release preparation from platform packaging.
  process.stdout.write('build_release_artifacts() { argc build-desktop --mode game --project game/serakki --project game/serakki-mini || return $?; argc build-desktop --mode mini --project game/serakki-mini; }\\n');
  process.stdout.write(result.stdout ?? "");
  process.exit(result.status ?? 1);
}
fs.appendFileSync(".mock/build-calls.jsonl", JSON.stringify(args) + "\\n");
const state = JSON.parse(fs.readFileSync(".mock/state.json", "utf8"));
if (state.packageFails && args[0] === "build-desktop") {
  console.error("Package failed"); process.exit(42);
}
if (args[0] === "build-desktop") {
  const edition = args[2] === "mini" ? "serakki-mini" : "serakki";
  fs.mkdirSync(".out/release", { recursive: true });
  for (const suffix of ["macos-arm64.dmg", "windows-x64.exe", "linux-x64.AppImage"])
    fs.writeFileSync(".out/release/" + edition + "-" + suffix, "fixture installer");
}
`,
		{
			mode: 0o755,
		},
	);
	await writeFile(
		join(root, "bin/uname"),
		'#!/bin/sh\ncase "$1" in -s) echo Darwin ;; -m) echo arm64 ;; *) exit 1 ;; esac\n',
		{
			mode: 0o755,
		},
	);
	await writeFile(join(root, "bin/docker"), '#!/bin/sh\n[ "$1" = info ]\n', {
		mode: 0o755,
	});

	await copyFile(
		resolve("test/scripts/releaseRequest.test/editor.mjs"),
		join(root, "bin/release editor.mjs"),
	);
	await writeFile(
		join(root, "bin/tsx"),
		`#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");
appendFileSync(".mock/utility-calls.jsonl", JSON.stringify(process.argv.slice(2)) + "\\n");
if (process.argv.includes("game-directory")) process.exit(0);
const result = spawnSync(process.execPath, [
  ${JSON.stringify(resolve("node_modules/tsx/dist/cli.mjs"))},
  "--tsconfig", ${JSON.stringify(resolve("tsconfig.json"))},
  ...process.argv.slice(2).map(argument => argument === "src/serakki-utils/serakki-utils.ts"
    ? ${JSON.stringify(resolve("src/serakki-utils/serakki-utils.ts"))} : argument),
], { stdio: "inherit" });
process.exit(result.status ?? 1);
`,
		{
			mode: 0o755,
		},
	);
	await writeFile(
		join(root, "bin/npm"),
		`#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const state = JSON.parse(fs.readFileSync(".mock/state.json", "utf8"));
if (state.npmVersionFails && process.argv[2] === "version") {
  fs.writeFileSync("package.json", "partial npm write");
  const other = "game/third-game/nested/project.json";
  fs.writeFileSync(other, "partial tracked hook write");
  spawnSync("git", ["add", "--", other], { stdio: "inherit" });
  process.exit(7);
}
const result = spawnSync("npm", process.argv.slice(2), {
  stdio: "inherit",
  env: { ...process.env, PATH: process.env.PATH.split(${JSON.stringify(delimiter)}).slice(1).join(${JSON.stringify(delimiter)}) },
});
process.exit(result.status ?? 1);
`,
		{
			mode: 0o755,
		},
	);
	await writeFile(join(root, "changelog/TEMPLATE.md"), "Template release notes\n");
	const manifest = {
		name: "release-fixture",
		version: "0.5.0",
		private: true,
	};
	await writeFile(join(root, "package.json"), JSON.stringify(manifest));
	await writeFile(
		join(root, "package-lock.json"),
		JSON.stringify({
			name: manifest.name,
			version: manifest.version,
			lockfileVersion: 3,
			packages: {
				"": {
					name: manifest.name,
					version: manifest.version,
				},
			},
		}),
	);
	for (const project of [
		...projectPaths,
		...untouchedProjects,
	]) {
		await mkdir(join(root, project, ".."), {
			recursive: true,
		});
		await writeFile(
			join(root, project),
			JSON.stringify({
				id: project,
				serakki: "0.5.0",
				version: "42.7.1",
				revision: 19,
				authored: {
					literal: "$HOME and `AVIF`",
					unknown: [
						1,
						true,
						null,
					],
				},
			}),
		);
	}
	await writeFile(
		join(root, ".gitignore"),
		"bin/\n.mock/\n.out/\norigin.git/\ngame/local-only/\n",
	);
	for (const tag of [
		"v1.2.3",
		"v1.2.3-dev.1",
	])
		await writeFile(join(root, "changelog", `${tag}.md`), changelog);
	await writeFile(join(root, ".mock/calls.jsonl"), "");
	await writeFile(join(root, ".mock/build-calls.jsonl"), "");
	await writeFile(join(root, ".mock/utility-calls.jsonl"), "");
	await writeFile(join(root, ".mock/state.json"), "{}");
	await gitFn("init", "-q", "-b", "main");
	await gitFn("config", "user.email", "fixture@example.invalid");
	await gitFn("config", "user.name", "Release fixture");
	let headSha = "";
	const commitFn = async () => {
		await gitFn("add", "-A");
		await gitFn("commit", "-qm", "Release fixture");
		headSha = (await gitFn("rev-parse", "HEAD")).stdout.trim();
	};
	await commitFn();
	await gitFn("init", "-q", "--bare", "origin.git");
	await gitFn("remote", "add", "origin", join(root, "origin.git"));
	await gitFn("push", "-qu", "origin", "main");
	let releaseInput = "";
	const releaseFn = (version = "1.2.3-dev.1", ...args: string[]) => {
		const command = execFileFn(
			"bash",
			[
				"Argcfile.sh",
				"release",
				version,
				...args,
			],
			{
				cwd: root,
				env: {
					...process.env,
					SERAKKI_MISE_ACTIVE: "1",
					EDITOR: `node "${join(root, "bin/release editor.mjs")}" --wait`,
					EDITED_CHANGELOG: changelog,
					PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
				},
			},
		);
		command.child.stdin?.end(releaseInput);
		return command;
	};
	const callsFn = async (path = ".mock/calls.jsonl") =>
		(await readFile(join(root, path), "utf8"))
			.trim()
			.split("\n")
			.filter(Boolean)
			.map((line) => z.array(z.string()).parse(JSON.parse(line)));
	const filesFn = async (paths = versionPaths) =>
		Object.fromEntries(
			await Promise.all(
				paths.map(async (path) => [
					path,
					await readFile(join(root, path)),
				]),
			),
		);
	return {
		root,
		gitFn,
		commitFn,
		releaseFn,
		callsFn,
		filesFn,
		get headSha() {
			return headSha;
		},
		set releaseInput(value: string) {
			releaseInput = value;
		},
	};
};
