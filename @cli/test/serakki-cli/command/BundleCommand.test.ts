import { execFile } from "node:child_process";
import { access, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { createProjectTestHarness } from "./fixture";

const execFileAsync = promisify(execFile);

it("claims only a new bundle target, preserves ordered pack identities and removes failed publication", async () => {
	const harness = await createProjectTestHarness("serakki-cli-bundle-");
	try {
		const first = await harness.createExternalProject("first");
		const second = await harness.createExternalProject("other pack");
		const projects = [
			"--project",
			first,
			"--project",
			second,
		];
		await execFileAsync(process.execPath, [
			".out/build/serakki.mjs",
			"game",
			"build",
			...projects,
		]);
		await writeFile(join(first, "build", "unrelated.txt"), "not a declared resource");
		const runBundleFn = (output: string, mode = "game", inputs = projects) =>
			execFileAsync(process.execPath, [
				".out/build/serakki.mjs",
				"game",
				"bundle",
				"--output",
				output,
				"--mode",
				mode,
				"--tutorial",
				second,
				...inputs,
			]);
		const existing = join(harness.temporaryDirectory, "existing");
		await mkdir(existing);
		await writeFile(join(existing, "keep.txt"), "user data");
		await expect(runBundleFn(existing)).rejects.toBeDefined();
		expect(await readdir(existing)).toEqual([
			"keep.txt",
		]);
		expect(await readFile(join(existing, "keep.txt"), "utf8")).toBe("user data");

		const output = join(harness.temporaryDirectory, "bundle");
		await runBundleFn(output);
		expect((await readdir(output)).sort()).toEqual([
			"default",
			"pack",
			"tutorial",
		]);
		for (const [project, slot] of [
			[
				first,
				"default",
			],
			[
				second,
				"pack/other%20pack",
			],
			[
				second,
				"tutorial",
			],
		]) {
			expect(await readFile(join(output, slot, "pack.json"))).toEqual(
				await readFile(join(project, "build", "pack.json")),
			);
		}
		await expect(access(join(output, "default", "unrelated.txt"))).rejects.toBeDefined();
		const invalidMini = join(harness.temporaryDirectory, "mini");
		await expect(runBundleFn(invalidMini, "mini")).rejects.toMatchObject({
			code: 1,
			stdout: expect.stringContaining("only its default game"),
		});
		await expect(access(invalidMini)).rejects.toBeDefined();
		const duplicate = join(harness.temporaryDirectory, "duplicate");
		await expect(
			runBundleFn(duplicate, "game", [
				"--project",
				first,
				"--project",
				first,
			]),
		).rejects.toMatchObject({
			code: 1,
			stdout: expect.stringContaining("Duplicate bundled package ID"),
		});
		await expect(access(duplicate)).rejects.toBeDefined();
		expect(await readFile(join(existing, "keep.txt"), "utf8")).toBe("user data");
	} finally {
		await harness.close();
	}
}, 30_000);
