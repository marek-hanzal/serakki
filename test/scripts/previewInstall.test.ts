import { execFile } from "node:child_process";
import {
	copyFile,
	mkdir,
	mkdtemp,
	readFile,
	realpath,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const execFileFn = promisify(execFile);
let root: string;
const sourceApplication = ".out/desktop/release/mac-arm64/Serakki.app";
const files = new Map([
	[
		"Contents/Resources/start/server/index.mjs",
		'export const loadFn = () => import("./lazy.mjs");',
	],
	[
		"Contents/Resources/start/server/lazy.mjs",
		'export const value = "retained module";',
	],
	[
		"Contents/Resources/start/public/assets/client.js",
		"retained client asset",
	],
	[
		"Contents/Resources/app.asar",
		"retained Electron code",
	],
	[
		"Contents/Resources/game/default/game.json",
		"retained game",
	],
]);
const runFn = (...args: string[]) =>
	execFileFn(
		"bash",
		[
			"Argcfile.sh",
			"preview-macos",
			...args,
		],
		{
			cwd: root,
			env: {
				...process.env,
				SERAKKI_MISE_ACTIVE: "1",
				SERAKKI_TEST_LAUNCH_ARGUMENTS: join(root, "launch-arguments"),
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki preview install "));
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	await mkdir(join(root, "bin"));
	await writeFile(
		join(root, "bin/open"),
		'#!/usr/bin/env bash\nprintf "%s\\n" "$@" > "$SERAKKI_TEST_LAUNCH_ARGUMENTS"\n',
		{
			mode: 0o755,
		},
	);
	for (const [file, bytes] of files) {
		await mkdir(dirname(join(root, sourceApplication, file)), {
			recursive: true,
		});
		await writeFile(join(root, sourceApplication, file), bytes);
	}
	await mkdir(join(root, sourceApplication, "Contents/MacOS"));
	await writeFile(join(root, sourceApplication, "Contents/MacOS/Serakki"), "executable", {
		mode: 0o755,
	});
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("installed macOS preview", () => {
	it("replaces only Preview and retains its lazy modules after desktop cleanup", async () => {
		const directory = "Installed Applications";
		const installed = join(root, directory, "Serakki Preview.app");
		const releasedCode = join(root, directory, "Serakki.app/Contents/Resources/app.asar");
		await mkdir(dirname(releasedCode), {
			recursive: true,
		});
		await writeFile(releasedCode, "released app");
		const staleChunk = join(installed, "Contents/Resources/start/server/stale.mjs");
		await mkdir(dirname(staleChunk), {
			recursive: true,
		});
		await writeFile(staleChunk, "obsolete chunk");
		await runFn("--install", directory, "--port", "32311");
		expect(await readFile(join(root, "launch-arguments"), "utf8")).toBe(
			`-n\n${await realpath(installed)}\n--args\n--port\n32311\n--serakki-parallel-preview\n`,
		);
		await expect(readFile(staleChunk)).rejects.toThrow();
		expect((await stat(join(installed, "Contents/MacOS/Serakki"))).mode & 0o777).toBe(0o755);
		const result = await execFileFn(process.execPath, [
			"--input-type=module",
			"-e",
			`import { rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { loadFn } = await import(pathToFileURL(process.argv[1]).href);
await rm(process.argv[2], { recursive: true, force: true });
console.log((await loadFn()).value);`,
			join(installed, "Contents/Resources/start/server/index.mjs"),
			join(root, ".out/desktop"),
		]);
		expect(result.stdout.trim()).toBe("retained module");
		expect(await readFile(releasedCode, "utf8")).toBe("released app");
		for (const [file, bytes] of files)
			expect(await readFile(join(installed, file), "utf8")).toBe(bytes);
	});

	it("rejects installation into disposable desktop output before replacing the source bundle", async () => {
		await expect(runFn("--install", ".out/desktop/release/mac-arm64")).rejects.toThrow(
			"Install preview outside .out/desktop",
		);
		for (const [file, bytes] of files)
			expect(await readFile(join(root, sourceApplication, file), "utf8")).toBe(bytes);
		await expect(readFile(join(root, "launch-arguments"))).rejects.toThrow();
	});
});
