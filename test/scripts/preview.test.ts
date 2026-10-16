import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBuildHarnessFn, type BuildHarness } from "./gameBuild.test/harness";

let harness: BuildHarness;
beforeEach(async () => {
	harness = await createBuildHarnessFn();
});
afterEach(async () => harness.closeFn());

describe("explicit build and preview boundaries", () => {
	it("rejects a missing native application without building or launching", async () => {
		const { root, runFn } = harness;
		await expect(runFn("preview-macos")).rejects.toThrow("Run argc build-macos first");
		for (const file of [
			"compiled-mode",
			"package-arguments",
			"preview-launch",
			"vite-invocations",
		])
			await expect(readFile(join(root, file))).rejects.toThrow();
		expect(await readFile(join(root, ".out/desktop/build/main/index.js"), "utf8")).toBe("");
	});
	it("opens the selected application without requiring any build tool or authored source", async () => {
		const { root, runFn } = harness;
		await runFn("build-macos", {}, [
			"--mode",
			"mini",
			"--project",
			"game/serakki-mini",
		]);
		const application = ".out/preview/macos/mini/mac-arm64/Serakki Mini Preview.app";
		for (const file of [
			"bin/vite",
			"bin/electron-vite",
			"bin/electron-builder",
			"bin/tsx",
			"game",
			".out/desktop",
		])
			await rm(join(root, file), {
				recursive: true,
			});
		await runFn("preview-macos", {}, [
			"--app",
			application,
			"--port",
			"32311",
		]);
		expect(await readFile(join(root, "preview-launch"), "utf8")).toBe(
			`-n\n${application}\n--args\n--port\n32311\n--serakki-parallel-preview\n`,
		);
	});
	it("requires the independently built CLI even when the desktop CLI exists", async () => {
		const { root, runFn } = harness;
		await expect(
			runFn("preview-cli", {}, [
				"--",
				"--version",
			]),
		).rejects.toThrow("Run argc build-cli first");
		await expect(readFile(join(root, "vite-invocations"))).rejects.toThrow();
		await expect(readFile(join(root, "compiled-mode"))).rejects.toThrow();
	});
	it("builds and runs the standalone CLI without touching desktop or Start output", async () => {
		const { root, writeFn, runFn } = harness;
		await writeFn(".out/desktop/retained", "desktop output");
		await writeFn(".output/server/index.mjs", "existing Start output");
		await runFn("build-cli");
		expect(await readFile(join(root, ".out/desktop/retained"), "utf8")).toBe("desktop output");
		expect(await readFile(join(root, ".output/server/index.mjs"), "utf8")).toBe(
			"existing Start output",
		);
		expect(await readFile(join(root, "vite-invocations"), "utf8")).toBe(
			"build --config src/application-build/config/CliViteConfig.ts\n",
		);
		const { stdout } = await runFn("preview-cli", {}, [
			"--",
			"--version",
		]);
		expect(stdout.trim()).toBe("serakki-cli v0.5.2-dev.1");
		await expect(readFile(join(root, "compiled-mode"))).rejects.toThrow();
		await expect(readFile(join(root, "build-invocations.jsonl"))).rejects.toThrow();
	});
	it("passes CLI arguments and its exit code through without rebuilding", async () => {
		const { root, writeFn, runFn } = harness;
		await writeFn(
			".out/cli/serakki.mjs",
			'import { writeFileSync } from "node:fs"; writeFileSync("cli-arguments", JSON.stringify(process.argv.slice(2))); process.exit(7);',
		);
		const arguments_ = [
			"editor",
			"import",
			"--input",
			"resource with spaces",
			"--",
			"literal",
		];
		await expect(
			runFn("preview-cli", {}, [
				"--",
				...arguments_,
			]),
		).rejects.toMatchObject({
			code: 7,
		});
		expect(JSON.parse(await readFile(join(root, "cli-arguments"), "utf8"))).toEqual(arguments_);
		await expect(readFile(join(root, "vite-invocations"))).rejects.toThrow();
	});
});
