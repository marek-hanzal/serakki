import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Stable PATH launchers keep executable identity fixed; mutable state stays in the exact fixture cwd.
const tool = process.argv[2];
const args = process.argv.slice(3);
const repository = fileURLToPath(new URL("../../../", import.meta.url));

if (tool === "argc") {
	if (args[0] === "--argc-eval") {
		const result = spawnSync(process.env.SERAKKI_RELEASE_ARGC, args, {
			stdio: [
				"inherit",
				"pipe",
				"inherit",
			],
			encoding: "utf8",
		});
		// Version/tag scenarios isolate release preparation from platform packaging.
		process.stdout.write(
			"build_release_artifacts() { argc build-desktop --mode game --project game/serakki --project game/serakki-mini || return $?; argc build-desktop --mode mini --project game/serakki-mini; }\n",
		);
		process.stdout.write(result.stdout ?? "");
		process.exit(result.status ?? 1);
	}
	appendFileSync(".mock/build-calls.jsonl", JSON.stringify(args) + "\n");
	if (args[0] === "build-desktop") {
		const edition = args[2] === "mini" ? "serakki-mini" : "serakki";
		mkdirSync(".out/release", {
			recursive: true,
		});
		for (const suffix of [
			"macos-arm64.dmg",
			"windows-x64.exe",
			"linux-x64.AppImage",
		])
			writeFileSync(`.out/release/${edition}-${suffix}`, "fixture installer");
	}
	process.exit(0);
}

if (tool === "tsx") {
	appendFileSync(".mock/utility-calls.jsonl", JSON.stringify(args) + "\n");
	if (args.includes("game-directory")) process.exit(0);
	const result = spawnSync(
		process.execPath,
		[
			resolve(repository, "node_modules/tsx/dist/cli.mjs"),
			"--tsconfig",
			resolve(repository, "tsconfig.json"),
			...args.map((argument) =>
				argument === "src/serakki-utils/serakki-utils.ts"
					? resolve(repository, argument)
					: argument,
			),
		],
		{
			stdio: "inherit",
		},
	);
	process.exit(result.status ?? 1);
}

if (tool === "npm") {
	const state = JSON.parse(readFileSync(".mock/state.json", "utf8"));
	if (state.npmVersionFails && args[0] === "version") {
		writeFileSync("package.json", "partial npm write");
		const other = "game/third-game/nested/project.json";
		writeFileSync(other, "partial tracked hook write");
		spawnSync(
			"git",
			[
				"add",
				"--",
				other,
			],
			{
				stdio: "inherit",
			},
		);
		process.exit(7);
	}
	const result = spawnSync("npm", args, {
		stdio: "inherit",
		env: {
			...process.env,
			PATH: process.env.PATH.split(delimiter).slice(1).join(delimiter),
		},
	});
	process.exit(result.status ?? 1);
}

throw new Error(`Unexpected release fixture tool: ${tool}`);
