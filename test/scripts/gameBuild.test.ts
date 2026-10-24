import { access, readFile, rm } from "node:fs/promises";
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
			"macos/Serakki.app/Contents/Resources",
			"macos/Serakki.app/Contents/MacOS/Serakki",
		],
		[
			"package_windows_artifacts",
			"windows/win-unpacked/resources",
			"serakki-x64.exe",
			"windows/resources",
			"windows/Serakki.exe",
		],
		[
			"package_linux_artifacts",
			"linux/linux-unpacked/resources",
			"serakki-x64.AppImage",
			"linux/resources",
			"linux/serakki",
		],
	])(
		"%s packages prepared trees without authored projects or invoking a build",
		async (command, output, artifact, steamResources, steamExecutable) => {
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
			await runFn(
				command,
				{},
				command === "package_macos_artifacts"
					? [
							"release",
						]
					: [
							"x64",
							"release",
						],
			);
			expect(
				await readFile(
					join(root, ".out/desktop/release", output, "game/default/a.avif"),
					"utf8",
				),
			).toBe("exact source bytes");
			expect(await readFile(join(root, ".out/release", artifact), "utf8")).toBe("artifact");
			expect(await readFile(join(root, ".out/steam/game", steamExecutable), "utf8")).toBe(
				"executable",
			);
			expect(
				await readFile(
					join(root, ".out/steam/game", steamResources, "game/default/a.avif"),
					"utf8",
				),
			).toBe("exact source bytes");
			expect(
				await readFile(
					join(root, ".out/steam/game", steamResources, "licenses/EULA.md"),
					"utf8",
				),
			).toBe("license bytes");
			if (command === "package_macos_artifacts") {
				expect(
					await readFile(
						join(
							root,
							".out/steam/game/macos/Serakki.app/Contents/fixture-notary-ticket",
						),
						"utf8",
					),
				).toBe("ticket");
				await expect(
					access(
						join(
							root,
							".out/desktop/release/macos/mac-arm64/Serakki.app/Contents/fixture-notary-ticket",
						),
					),
				).rejects.toThrow();
			}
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
			runFn(
				"package_linux_artifacts",
				{
					[flag]: "1",
				},
				[
					"x64",
					"release",
				],
			),
		).rejects.toThrow();
		await expect(access(join(root, ".out/steam/game/linux"))).rejects.toThrow();
	});
	it.each([
		[
			"Apple returns Invalid with exit code zero",
			{
				NOTARY_STATUS: "Invalid",
			},
			"Apple rejected the DMG",
		],
		[
			"app ticket attachment fails",
			{
				FAIL_APP_STAPLE: "1",
			},
			"App ticket attachment failed",
		],
	] as const)("keeps previous distributed files when %s", async (_, environment, message) => {
		const artifact = ".out/release/serakki-arm64.dmg";
		await writeFn(".out/desktop/game/default/pack.json", '{"meta":{"id":"main"}}');
		await writeFn(artifact, "previous trusted installer");
		await writeFn(".out/steam/game/macos/previous.bin", "previous trusted payload");
		await expect(
			runFn("package_macos_artifacts", environment, [
				"release",
			]),
		).rejects.toThrow(message);
		expect(await readFile(join(root, artifact), "utf8")).toBe("previous trusted installer");
		expect(await readFile(join(root, ".out/steam/game/macos/previous.bin"), "utf8")).toBe(
			"previous trusted payload",
		);
		await expect(access(join(root, ".out/steam/game/macos.pending"))).rejects.toThrow();
	});
	it("rejects an incomplete staged Steam payload before starting release packagers or removing previous installers", async () => {
		await writeFn(".out/desktop/game/default/pack.json", '{"meta":{"id":"main"}}');
		await writeFn(".out/desktop/release/previous.bin", "previous installer");
		for (const file of [
			".out/desktop/steam/win64/steam_api64.dll",
			".out/desktop/steam/osx/libserakki_overlay.dylib",
		]) {
			const content = await readFile(join(root, file), "utf8");
			await writeFn(file, "");
			await expect(
				runFn("package_desktop", {}, [
					"all",
					"x64",
					"release",
				]),
			).rejects.toThrow(/Missing or empty/);
			await expect(readFile(join(root, "package-arguments"))).rejects.toThrow();
			expect(await readFile(join(root, ".out/desktop/release/previous.bin"), "utf8")).toBe(
				"previous installer",
			);
			await writeFn(file, content);
		}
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
			await runFn(
				"package_linux_artifacts",
				{
					SERAKKI_MODE: inherited,
				},
				[
					"x64",
					"release",
				],
			);
			expect(await readFile(join(root, "verified-mode"), "utf8")).toBe(`${compiled}\n`);
			expect(
				await readFile(
					join(
						root,
						`.out/steam/${compiled}/linux/${compiled === "mini" ? "serakki-mini" : "serakki"}`,
					),
					"utf8",
				),
			).toBe("executable");
			expect(await callsFn()).toEqual(built);
		},
	);
});
