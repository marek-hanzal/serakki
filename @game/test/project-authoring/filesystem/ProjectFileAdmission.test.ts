import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { createProjectFilesHarness } from "./ProjectFiles.test/harness";

const harnesses: Array<Awaited<ReturnType<typeof createProjectFilesHarness>>> = [];
afterEach(async () => {
	for (const harness of harnesses.splice(0)) await harness.close();
});
const openFn = async () => {
	const harness = await createProjectFilesHarness();
	harnesses.push(harness);
	await harness.write({
		version: parseVersionFn(studioTestPayload.version),
		revision: 1,
		config: studioTestPayload.config,
		resources: studioTestPayload.resources,
	});
	const target = join(harness.root, "project.json");
	return {
		harness,
		target,
		project: JSON.parse(await readFile(target, "utf8")),
	};
};

it("rejects missing declared media before admitting the authored snapshot", async () => {
	const { harness, target, project } = await openFn();
	project.resources.push({
		uid: 0xffff_fe01,
		type: "music",
		title: "Missing media",
	});
	await writeFile(target, JSON.stringify(project));
	await expect(harness.read()).rejects.toMatchObject({
		reason: {
			_tag: "NotFound",
		},
	});
});

it("admits only same-major writer provenance without rewriting project bytes", async () => {
	const { harness, target, project } = await openFn();
	const major = Number(SerakkiAppVersion.split(".")[0]);
	project.serakki = `${major}.999.999`;
	const compatible = JSON.stringify(project);
	await writeFile(target, compatible);
	await expect(harness.read()).resolves.toMatchObject({
		marker: {
			serakki: project.serakki,
			revision: project.revision,
		},
	});
	await expect(readFile(target, "utf8")).resolves.toBe(compatible);
	project.serakki = `${major + 1}.0.0`;
	const incompatible = JSON.stringify(project);
	await writeFile(target, incompatible);
	await expect(harness.read()).rejects.toMatchObject({
		_tag: "SerakkiVersionIncompatibleError",
		artifact: "Studio project",
	});
	await expect(readFile(target, "utf8")).resolves.toBe(incompatible);
});
