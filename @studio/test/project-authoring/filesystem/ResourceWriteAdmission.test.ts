import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-resource-admission-");
});
afterEach(async () => harness.close());

describe("resource write admission", () => {
	it("rejects a cross-type import before replacing source bytes or references", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Project root missing.");
		const files = [
			"project.json",
			"artwork/402.avif",
		];
		const before = await Promise.all(files.map((file) => readFile(join(root, file))));
		const source = join(harness.temporaryDirectory, "image.avif");
		const bytes = createTestAvifBytes();
		await writeFile(source, bytes);

		await expect(
			Effect.runPromise(
				repository.upsertResourceFilesFx({
					projectId: project.projectId,
					resources: [
						{
							uid: 7001,
							type: "image",
							title: "new-image",
							path: source,
							size: bytes.byteLength,
						},
						{
							uid: U.waterArtwork,
							type: "image",
							title: "item-water",
							path: source,
							size: bytes.byteLength,
						},
					],
				}),
			),
		).rejects.toMatchObject({
			operation: "upsert-resource",
		});

		expect(await Promise.all(files.map((file) => readFile(join(root, file))))).toEqual(before);
		expect(await readdir(join(root, "image"))).not.toContain("7001.avif");
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
	});
});
