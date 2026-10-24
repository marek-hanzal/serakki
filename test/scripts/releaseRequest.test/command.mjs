import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, resolve } from "node:path";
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
		process.stdout.write("sleep() { :; }\n");
		process.stdout.write(result.stdout ?? "");
		process.exit(result.status ?? 1);
	}
	appendFileSync(".mock/build-calls.jsonl", JSON.stringify(args) + "\n");
	if (args[0] === "build-desktop") {
		const state = JSON.parse(readFileSync(".mock/state.json", "utf8"));
		const edition = args[2] === "mini" ? "serakki-mini" : "serakki";
		mkdirSync(".out/release", {
			recursive: true,
		});
		for (const suffix of [
			"arm64.dmg",
			"x64.exe",
			"x64.AppImage",
		])
			writeFileSync(`.out/release/${edition}-${suffix}`, "fixture installer");
		if (edition === "serakki-mini") {
			if (state.packagingFails) process.exit(7);
			for (const entry of [
				"windows/Serakki Mini.exe",
				"macos/Serakki Mini.app/Contents/MacOS/Serakki Mini",
				"linux/serakki-mini",
			]) {
				if (state.missingMiniLinux && entry.startsWith("linux/")) continue;
				const path = `.out/steam/mini/${entry}`;
				mkdirSync(dirname(path), {
					recursive: true,
				});
				writeFileSync(path, "frozen Mini fixture");
			}
			if (state.buildChangesCheckout) writeFileSync("unrelated.txt", "Concurrent edit\n");
		}
	}
	process.exit(0);
}

if (tool === "steamcmd") {
	const state = JSON.parse(readFileSync(".mock/state.json", "utf8"));
	appendFileSync(".mock/steam-calls.jsonl", JSON.stringify(args) + "\n");
	if (state.steamLoginFails) process.exit(6);
	if (state.steamLoginChangesCheckout && !args.includes("+run_app_build"))
		writeFileSync("game/third-game/project.json", "Concurrent project edit\n");
	if (args.includes("+run_app_build")) {
		const input = readFileSync(args.at(-2), "utf8");
		const output = resolve(".out/steam/steampipe/mini");
		const log = `${output}/app_build_5475010.log`;
		mkdirSync(output, {
			recursive: true,
		});
		writeFileSync(".mock/steam-upload-input.vdf", input);
		if (args.includes("-preview")) {
			if (!state.steamPreviewFails)
				writeFileSync(log, "Successfully finished AppID 5475010 build preview.\n");
		} else {
			if (!existsSync(".out/steam/mini/linux/serakki-mini")) process.exit(9);
			if (!state.steamUploadFails)
				writeFileSync(log, "Successfully finished AppID 5475010 build (BuildID 12345).\n");
			if (state.uploadChangesCheckout) writeFileSync("unrelated.txt", "Concurrent edit\n");
		}
	}
	process.exit(0);
}

if (tool === "curl") {
	const state = JSON.parse(readFileSync(".mock/state.json", "utf8"));
	const header = readFileSync(0, "utf8");
	if (header !== 'header = "x-webapi-key: 0123456789abcdef0123456789abcdef"\n')
		throw new Error("Missing private publisher header on stdin");
	appendFileSync(".mock/publisher-calls.jsonl", JSON.stringify(args) + "\n");
	const output = args[args.indexOf("--output") + 1];
	if (args.includes("POST")) {
		writeFileSync(".mock/activation-requested", "12345");
		writeFileSync(
			output,
			JSON.stringify({
				response: {
					result: 1,
				},
			}),
		);
		let status = "200";
		if (state.publisherPending || state.publisherNeedsConfirmation) status = "201";
		if (state.publisherActivationFails) status = "403";
		process.stdout.write(status);
	} else {
		const requested = existsSync(".mock/activation-requested");
		const publicBuild = requested && !state.publisherPending ? 12345 : 9000;
		writeFileSync(
			output,
			JSON.stringify({
				response: {
					result: 1,
					betas: {
						public: {
							BuildID: publicBuild,
						},
					},
				},
			}),
		);
		process.stdout.write(state.publisherReadFails ? "403" : "200");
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
