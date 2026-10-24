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
	it("opens the selected application without requiring any build tool or authored source", async () => {
		const { root, runFn } = harness;
		await rm(join(root, ".steam/sdk"), {
			recursive: true,
		});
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
});
