import { readFile, writeFile } from "node:fs/promises";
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
	harness = await createProjectTestHarness("serakki-write-admission-");
});
afterEach(async () => harness.close());

describe("incremental write admission", () => {
	it("rejects new Artwork colliding with an unchanged filename on case-insensitive filesystems", async () => {
		const repository = await harness.openRepository();
		const initial = await harness.createProject(repository);
		const bytes = createTestAvifBytes();
		const firstPath = join(harness.temporaryDirectory, "first.avif");
		const secondPath = join(harness.temporaryDirectory, "second.avif");
		await Promise.all([
			writeFile(firstPath, bytes),
			writeFile(secondPath, bytes),
		]);
		const project = await Effect.runPromise(
			repository.upsertResourceFilesFx({
				projectId: initial.projectId,
				resources: [
					{
						uid: "Ore",
						type: "artwork",
						title: "Ore",
						path: firstPath,
						size: bytes.byteLength,
					},
				],
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Project root missing.");
		await Effect.runPromise(repository.awaitIdleFx);
		const marker = await readFile(join(root, "project.json"));
		await expect(
			Effect.runPromise(
				repository.upsertResourceFilesFx({
					projectId: project.projectId,
					resources: [
						{
							uid: "ore",
							type: "artwork",
							title: "ore",
							path: secondPath,
							size: bytes.byteLength,
						},
					],
				}),
			),
		).rejects.toBeDefined();
		expect(new Uint8Array(await readFile(join(root, "artwork", "Ore.avif")))).toEqual(bytes);
		expect(await readFile(join(root, "project.json"))).toEqual(marker);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
	});
});
