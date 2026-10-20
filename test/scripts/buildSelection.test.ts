import { readFile, readdir } from "node:fs/promises";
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
beforeEach(async () => {
	harness = await createBuildHarnessFn();
	({ root, runFn, writeFn } = harness);
});
afterEach(async () => harness.closeFn());

describe("explicit native build selection", () => {
	it.each([
		"dev",
		"build-desktop",
		"build-macos",
		"check",
	])("requires explicit project selection before %s starts work", async (command) => {
		await expect(runFn(command)).rejects.toThrow("Select game content explicitly");
		await expect(readFile(join(root, "compiled-mode"))).rejects.toThrow();
		await expect(readFile(join(root, "build-invocations.jsonl"))).rejects.toThrow();
	});
	it("rejects an invalid application mode before replacing prepared output", async () => {
		await writeFn(".out/desktop/previous", "previous output");
		await expect(
			runFn("build-macos", {}, [
				"--mode",
				"invalid",
				...fullProjects,
			]),
		).rejects.toThrow("Expected application mode");
		expect(await readFile(join(root, ".out/desktop/previous"), "utf8")).toBe("previous output");
		await expect(readFile(join(root, "compiled-mode"))).rejects.toThrow();
	});
	it("rejects duplicate project paths before compiling any game", async () => {
		await expect(
			runFn("build-desktop", {}, [
				"--project",
				"game/serakki",
				"--project",
				"./game/serakki",
			]),
		).rejects.toThrow("Duplicate project selection");
		await expect(readFile(join(root, "build-invocations.jsonl"))).rejects.toThrow();
	});
	it("rejects additional Mini projects before compiling or clearing application output", async () => {
		await expect(
			runFn("build-macos", {}, [
				"--mode",
				"mini",
				...fullProjects,
			]),
		).rejects.toThrow("A Mini distribution accepts only its default game");
		await expect(readFile(join(root, "compiled-mode"))).rejects.toThrow();
	});
	it("clears earlier game staging when only the application is requested", async () => {
		await writeFn(".out/desktop/game/default/pack.json", "stale game");
		await runFn("build-desktop", {}, [
			"--mode",
			"mini",
			"--skip-game",
		]);
		expect(await readdir(join(root, ".out/desktop/game"))).toEqual([]);
		expect(await readFile(join(root, "compiled-mode"), "utf8")).toBe("mini\n");
		await expect(readFile(join(root, "build-invocations.jsonl"))).rejects.toThrow();
	});
});
