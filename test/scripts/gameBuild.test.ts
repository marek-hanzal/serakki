import { cp, readFile, readdir, rm } from "node:fs/promises";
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
	it("compiles fresh config independently of desktop output on every invocation", async () => {
		await rm(join(root, ".out/desktop"), {
			recursive: true,
			force: true,
		});
		await runFn("build-game", {}, [
			"--project",
			"game/serakki",
		]);
		await writeFn("game/serakki/game.json", '{"meta":{"id":"serakki","title":"Fresh"}}');
		await runFn("build-game", {}, [
			"--project",
			"game/serakki",
		]);
		expect(await callsFn()).toHaveLength(2);
		expect(
			JSON.parse(await readFile(join(root, "game/serakki/build/pack.json"), "utf8")).meta
				.title,
		).toBe("Fresh");
		expect(await readFile(join(root, "game/serakki/build/a.avif"), "utf8")).toBe(
			"prepared bytes",
		);
	});
	it("prepares full development using the source CLI and both games", async () => {
		await runFn("dev", {}, [
			"--control",
			...fullProjects,
		]);
		expect(await callsFn()).toEqual([
			{
				cli: "source",
				project: "game/serakki",
			},
			{
				cli: "source",
				project: "game/serakki-mini",
			},
		]);
		expect(await readFile(join(root, "dev-control"), "utf8")).toBe("1");
		expect((await readdir(join(root, ".out/desktop/game"))).sort()).toEqual([
			"additional",
			"default",
		]);
	});
	it("builds a selected Mini application once and retains its default in a folder containing spaces", async () => {
		await cp(join(root, "game/serakki-mini"), join(root, "game/tiny world"), {
			recursive: true,
		});
		await runFn("build-macos", {}, [
			"--mode",
			"mini",
			"--project",
			"game/tiny world",
		]);
		expect(await callsFn()).toEqual([
			{
				cli: "compiled",
				project: "game/tiny world",
			},
		]);
		expect(await readFile(join(root, "compiled-mode"), "utf8")).toBe("mini\n");
		expect(await readdir(join(root, ".out/desktop/game"))).toEqual([
			"default",
		]);
		await expect(readFile(join(root, "preview-launch"))).rejects.toThrow();
		expect(
			await readFile(
				join(
					root,
					".out/preview/macos/mini/mac-arm64/Serakki Mini Preview.app/Contents/Resources/game/default/pack.json",
				),
			),
		).toEqual(await readFile(join(root, ".out/desktop/game/default/pack.json")));
	});
	it("prepares no game when the macOS build explicitly skips it", async () => {
		await runFn("build-macos", {}, [
			"--skip-game",
		]);
		expect(await readdir(join(root, ".out/desktop/game"))).toEqual([]);
		expect(
			await readdir(
				join(
					root,
					".out/preview/macos/game/mac-arm64/Serakki Preview.app/Contents/Resources/game",
				),
			),
		).toEqual([]);
		await expect(readFile(join(root, "build-invocations.jsonl"))).rejects.toThrow();
	});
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
			"package-macos",
			"mac-arm64/Serakki.app/Contents/Resources",
		],
		[
			"package-windows",
			"win-unpacked/resources",
		],
		[
			"package-linux",
			"linux-unpacked/resources",
		],
	])(
		"%s packages prepared trees without authored projects or invoking a build",
		async (command, output) => {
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
			await expect(readFile(join(root, "build-invocations.jsonl"))).rejects.toThrow();
			await expect(readFile(join(root, "compiled-mode"))).rejects.toThrow();
		},
	);
	it("packages Linux arm64 in its exact artifact directory without rebuilding", async () => {
		await runFn("build-desktop", {}, fullProjects);
		await runFn("package-linux", {}, [
			"--arch",
			"arm64",
		]);
		expect(await readFile(join(root, "package-arguments"), "utf8")).toContain("--arm64");
		expect(
			await readFile(
				join(
					root,
					".out/desktop/release/linux-arm64-unpacked/resources/game/default/a.avif",
				),
				"utf8",
			),
		).toBe("prepared bytes");
		expect(await callsFn()).toHaveLength(2);
	});
	it("rejects an unsupported Linux architecture before changing the compiled output", async () => {
		await expect(
			runFn("package-linux", {}, [
				"--arch",
				"invalid",
			]),
		).rejects.toThrow("Expected Linux architecture");
		expect(await readFile(join(root, ".out/desktop/build/main/index.js"), "utf8")).toBe("");
		await expect(readFile(join(root, "package-arguments"))).rejects.toThrow();
	});
	it.each([
		"TAMPER_GAME",
		"EXTRA_GAME",
		"TAMPER_LEGAL",
	])("rejects changed or extra packaged content: %s", async (flag) => {
		await runFn("build-desktop", {}, fullProjects);
		await expect(
			runFn("package-linux", {
				[flag]: "1",
			}),
		).rejects.toThrow();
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
					"package-linux",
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
			await runFn("package-linux", {
				SERAKKI_MODE: inherited,
			});
			expect(await readFile(join(root, "verified-mode"), "utf8")).toBe(`${compiled}\n`);
			expect(await callsFn()).toEqual(built);
		},
	);
	it("packages a Mini selected by build without repeating its mode or building its content again", async () => {
		await runFn("build-desktop", {}, [
			"--mode",
			"mini",
			"--project",
			"game/serakki-mini",
		]);
		const built = await callsFn();
		expect(built).toHaveLength(1);
		await runFn("package-linux");
		expect(await readFile(join(root, "verified-mode"), "utf8")).toBe("mini\n");
		expect(await callsFn()).toEqual(built);
	});
	it("builds each game once and reuses the prepared bundle across packaging targets", async () => {
		await runFn("build-desktop", {}, fullProjects);
		const built = await callsFn();
		expect(built.map((call) => call.project)).toEqual([
			"game/serakki",
			"game/serakki-mini",
		]);
		await runFn("package-linux");
		await runFn("package-windows");
		expect(await callsFn()).toEqual(built);
	});
});
