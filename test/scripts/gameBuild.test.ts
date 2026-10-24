import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBuildHarnessFn, type BuildHarness } from "./gameBuild.test/harness";

const fullProjects = [
	"--project",
	"game/serakki",
	"--project",
	"game/serakki-mini",
];

let harness: BuildHarness;
let root: BuildHarness["root"];
let runFn: BuildHarness["runFn"];
let writeFn: BuildHarness["writeFn"];
let callsFn: BuildHarness["callsFn"];
beforeEach(async () => {
	harness = await createBuildHarnessFn();
	({ root, runFn, writeFn, callsFn } = harness);
});
afterEach(async () => harness.closeFn());

describe("repository game directory preparation", () => {
	it("clears stale staging on a build or admission failure", async () => {
		for (const env of [
			{
				FAIL_BUILD: "1",
			},
			{
				FAIL_STAGE: "1",
			},
		]) {
			await writeFn(".out/desktop/game/stale.json", "previous game");
			await expect(runFn("build-desktop", env, fullProjects)).rejects.toThrow();
			await expect(readFile(join(root, ".out/desktop/game/stale.json"))).rejects.toThrow();
		}
	});
	it.each([
		[
			"package_macos_artifacts",
			"macos/mac-arm64/Serakki.app/Contents/Resources",
			"serakki-arm64.dmg",
		],
		[
			"package_windows_artifacts",
			"windows/win-unpacked/resources",
			"serakki-x64.exe",
		],
		[
			"package_linux_artifacts",
			"linux/linux-unpacked/resources",
			"serakki-x64.AppImage",
		],
	])(
		"%s packages prepared trees without authored projects or invoking a build",
		async (command, output, artifact) => {
			await writeFn(".out/desktop/game/default/pack.json", '{"meta":{"id":"main"}}');
			await writeFn(".out/desktop/game/default/a.avif", "exact source bytes");
			await writeFn(
				".out/desktop/game/additional/serakki-mini/pack.json",
				'{"meta":{"id":"serakki-mini"}}',
			);
			await writeFn(".out/desktop/game/additional/serakki-mini/a.avif", "exact mini bytes");
			await rm(join(root, "game"), {
				recursive: true,
			});
			await runFn(command);
			expect(
				await readFile(
					join(root, ".out/desktop/release", output, "game/default/a.avif"),
					"utf8",
				),
			).toBe("exact source bytes");
			expect(await readFile(join(root, ".out/release", artifact), "utf8")).toBe("artifact");
			await expect(readFile(join(root, "build-invocations.jsonl"))).rejects.toThrow();
			await expect(readFile(join(root, "compiled-mode"))).rejects.toThrow();
		},
	);
	it.each([
		"TAMPER_GAME",
		"EXTRA_GAME",
		"TAMPER_LEGAL",
	])("rejects changed or extra packaged content: %s", async (flag) => {
		await runFn("build-desktop", {}, fullProjects);
		await expect(
			runFn("package_linux_artifacts", {
				[flag]: "1",
			}),
		).rejects.toThrow();
	});
	it("keeps the previous distributed DMG when Apple returns Invalid with exit code zero", async () => {
		const artifact = ".out/release/serakki-arm64.dmg";
		await writeFn(".out/desktop/game/default/pack.json", '{"meta":{"id":"main"}}');
		await writeFn(artifact, "previous trusted installer");
		await expect(
			runFn(
				"package_macos_artifacts",
				{
					NOTARY_STATUS: "Invalid",
				},
				[
					"release",
				],
			),
		).rejects.toThrow("Apple rejected the DMG");
		expect(await readFile(join(root, artifact), "utf8")).toBe("previous trusted installer");
	});
	it.each([
		"missing desktop",
		"missing mode",
		"invalid mode",
		"wrong version",
		"missing game",
		"invalid game",
	])(
		"rejects %s before invoking the packager or removing previous installers",
		async (failure) => {
			await runFn("build-desktop", {}, fullProjects);
			await writeFn(".out/desktop/release/previous.bin", "previous installer");
			await rm(join(root, "package-arguments"));
			if (failure === "missing desktop")
				await rm(join(root, ".out/desktop/build/preload/index.cjs"));
			if (failure === "missing mode")
				await rm(join(root, ".out/desktop/build/main/build.js"));
			if (failure === "invalid mode")
				await writeFn(
					".out/desktop/build/main/build.js",
					'export const SerakkiBuild = { mode: "invalid" };',
				);
			if (failure === "wrong version") await writeFn("package.json", '{"version":"9.9.9"}');
			if (failure === "missing game")
				await rm(join(root, ".out/desktop/game/default/pack.json"));
			await expect(
				runFn(
					"package_linux_artifacts",
					failure === "invalid game"
						? {
								FAIL_VERIFY: "1",
							}
						: {},
				),
			).rejects.toThrow();
			await expect(readFile(join(root, "package-arguments"))).rejects.toThrow();
			expect(await readFile(join(root, ".out/desktop/release/previous.bin"), "utf8")).toBe(
				"previous installer",
			);
		},
	);
	it.each([
		[
			"mini",
			"game",
		],
		[
			"game",
			"mini",
		],
		[
			"mini",
			"invalid",
		],
	])(
		"verifies compiled %s mode independently of inherited %s mode",
		async (compiled, inherited) => {
			await runFn(
				"build-desktop",
				{
					SERAKKI_MODE: inherited,
				},
				[
					"--mode",
					compiled,
					"--project",
					"game/serakki-mini",
				],
			);
			const built = await callsFn();
			await runFn("package_linux_artifacts", {
				SERAKKI_MODE: inherited,
			});
			expect(await readFile(join(root, "verified-mode"), "utf8")).toBe(`${compiled}\n`);
			expect(await callsFn()).toEqual(built);
		},
	);
});
