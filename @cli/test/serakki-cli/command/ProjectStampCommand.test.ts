import { execFile } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { createProjectTestHarness, U } from "./fixture";

const execFileAsync = promisify(execFile);

it("stamps schema-valid projects across writer majors, preserves authored data and skips invalid siblings without descending further", async () => {
	const harness = await createProjectTestHarness("serakki-cli-stamp-");
	try {
		const first = await harness.createExternalProject("a-first");
		const invalid = await harness.createExternalProject("m-invalid");
		const last = await harness.createExternalProject("z-last");
		const firstSnapshot = ProjectSchema.parse(
			JSON.parse(await readFile(join(first, "project.json"), "utf8")),
		);
		firstSnapshot.serakki = "999.0.0";
		await writeFile(join(first, "project.json"), JSON.stringify(firstSnapshot));
		await rm(join(last, "image"), {
			recursive: true,
		});
		await writeFile(join(harness.projectsRoot, "readme.txt"), "not a project");
		const nested = join(harness.projectsRoot, "container", "nested");
		await mkdir(join(harness.projectsRoot, "container"));
		await cp(first, nested, {
			recursive: true,
		});
		const broken = ProjectSchema.parse(
			JSON.parse(await readFile(join(invalid, "project.json"), "utf8")),
		);
		broken.config.items[U.water].uid = 0;
		const rejected = JSON.stringify(broken);
		await writeFile(join(invalid, "project.json"), rejected);
		const beforeFirst = await readFile(join(first, "project.json"), "utf8");
		const beforeLast = await readFile(join(last, "project.json"), "utf8");
		const mediaPath = join(first, "image", `${U.hero}.avif`);
		const media = await readFile(mediaPath);
		const version = "123.4.5";
		await execFileAsync(process.execPath, [
			".out/build/serakki.mjs",
			"project",
			"stamp",
			"--root",
			harness.projectsRoot,
			"--serakki",
			version,
		]);
		for (const [root, before] of [
			[
				first,
				beforeFirst,
			],
			[
				last,
				beforeLast,
			],
		]) {
			expect(JSON.parse(await readFile(join(root, "project.json"), "utf8"))).toEqual({
				...JSON.parse(before),
				serakki: version,
			});
		}
		expect(await readFile(join(invalid, "project.json"), "utf8")).toBe(rejected);
		expect(await readFile(join(nested, "project.json"), "utf8")).toBe(beforeFirst);
		expect(await readFile(mediaPath)).toEqual(media);
		const stamped = await readFile(join(first, "project.json"), "utf8");
		await execFileAsync(process.execPath, [
			".out/build/serakki.mjs",
			"project",
			"stamp",
			"--root",
			first,
			"--serakki",
			version,
		]);
		expect(await readFile(join(first, "project.json"), "utf8")).toBe(stamped);
	} finally {
		await harness.close();
	}
}, 30_000);
