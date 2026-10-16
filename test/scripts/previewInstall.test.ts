import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBuildHarnessFn, type BuildHarness } from "./gameBuild.test/harness";

const execFileFn = promisify(execFile);
let harness: BuildHarness;
const sourceApplication = ".out/preview/macos/game/mac-arm64/Serakki Preview.app";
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
]);
beforeEach(async () => {
	harness = await createBuildHarnessFn();
	for (const [file, bytes] of files)
		await harness.writeFn(file.replace("Contents/Resources/start", ".output"), bytes);
});
afterEach(async () => harness.closeFn());

describe("installed macOS preview", () => {
	it("replaces only Preview and retains its lazy modules after desktop cleanup", async () => {
		const { root, writeFn, runFn } = harness;
		const directory = "Installed Applications";
		const installed = join(root, directory, "Serakki Preview.app");
		const releasedCode = join(root, directory, "Serakki.app/Contents/Resources/app.asar");
		await writeFn(`${directory}/Serakki.app/Contents/Resources/app.asar`, "released app");
		const staleChunk = join(installed, "Contents/Resources/start/server/stale.mjs");
		await writeFn(
			`${directory}/Serakki Preview.app/Contents/Resources/start/server/stale.mjs`,
			"obsolete chunk",
		);
		await runFn("build-macos", {}, [
			"--project",
			"game/serakki",
			"--project",
			"game/serakki-mini",
			"--install",
			directory,
		]);
		await expect(readFile(join(root, "preview-launch"))).rejects.toThrow();
		await runFn("preview-macos", {}, [
			"--app",
			installed,
			"--port",
			"32311",
		]);
		expect(await readFile(join(root, "preview-launch"), "utf8")).toBe(
			`-n\n${installed}\n--args\n--port\n32311\n--serakki-parallel-preview\n`,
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

	it.each([
		".out/desktop/release/mac-arm64",
		".out/preview/macos/game",
	])(
		"rejects installation into disposable output at %s before replacing its application",
		async (directory) => {
			const { root, runFn } = harness;
			await expect(
				runFn("build-macos", {}, [
					"--project",
					"game/serakki",
					"--project",
					"game/serakki-mini",
					"--install",
					directory,
				]),
			).rejects.toThrow("Install preview outside .out");
			for (const [file, bytes] of files)
				expect(await readFile(join(root, sourceApplication, file), "utf8")).toBe(bytes);
			await expect(readFile(join(root, "preview-launch"))).rejects.toThrow();
		},
	);
	it("retains full and Mini preview applications together in build and installation output", async () => {
		const { root, runFn, callsFn } = harness;
		const directory = "Installed Applications";
		await runFn("build-macos", {}, [
			"--project",
			"game/serakki",
			"--project",
			"game/serakki-mini",
			"--install",
			directory,
		]);
		const fullPack = join(
			directory,
			"Serakki Preview.app/Contents/Resources/game/default/pack.json",
		);
		const full = await readFile(join(root, fullPack));
		await runFn("build-macos", {}, [
			"--mode",
			"mini",
			"--project",
			"game/serakki-mini",
			"--install",
			directory,
		]);
		expect(await readFile(join(root, fullPack))).toEqual(full);
		expect(
			await readFile(
				join(root, sourceApplication, "Contents/Resources/game/default/pack.json"),
			),
		).toEqual(full);
		const miniPack = await readFile(
			join(
				root,
				directory,
				"Serakki Mini Preview.app/Contents/Resources/game/default/pack.json",
			),
			"utf8",
		);
		expect(JSON.parse(miniPack).meta.id).toBe("serakki-mini");
		expect(
			await readFile(
				join(
					root,
					".out/preview/macos/mini/mac-arm64/Serakki Mini Preview.app/Contents/Resources/game/default/pack.json",
				),
				"utf8",
			),
		).toBe(miniPack);
		expect((await callsFn()).map((call) => call.project)).toEqual([
			"game/serakki",
			"game/serakki-mini",
			"game/serakki-mini",
		]);
		await expect(readFile(join(root, "preview-launch"))).rejects.toThrow();
	});
	it.each([
		"FAIL_VERIFY",
		"TAMPER_LEGAL",
	])("keeps the installed application when rebuild validation fails at %s", async (failure) => {
		const { root, runFn, writeFn } = harness;
		await writeFn(
			"Installed Applications/Serakki Preview.app/previous",
			"previous installed application",
		);
		await expect(
			runFn(
				"build-macos",
				{
					[failure]: "1",
				},
				[
					"--project",
					"game/serakki",
					"--project",
					"game/serakki-mini",
					"--install",
					"Installed Applications",
				],
			),
		).rejects.toThrow();
		expect(
			await readFile(
				join(root, "Installed Applications/Serakki Preview.app/previous"),
				"utf8",
			),
		).toBe("previous installed application");
		await expect(readFile(join(root, "preview-launch"))).rejects.toThrow();
	});
});
