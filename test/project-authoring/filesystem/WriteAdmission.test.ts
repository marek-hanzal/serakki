import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestAvifBytes } from "~test/serapack-support/fn/createTestAvifBytes";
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
	it.each([
		"key mismatch",
		"duplicate UID",
	] as const)(
		"rejects %s without publishing any part of a replacement config",
		async (failure) => {
			const repository = await harness.openRepository();
			const project = await harness.createProject(repository);
			const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
			if (root === null) throw new Error("Project root missing.");
			const files = [
				"game.json",
				"project.json",
				"items/water.json",
			];
			const before = await Promise.all(files.map((file) => readFile(join(root, file))));
			const water = requireConfigItem(project.config, "water");
			const items: Record<string, typeof water> =
				failure === "key mismatch"
					? {
							wrong: water,
						}
					: {
							water,
							other: {
								...water,
							},
						};
			await expect(
				Effect.runPromise(
					repository.replaceConfigFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						config: {
							...serializeGameConfigFn(project.config),
							items,
						},
					}),
				),
			).rejects.toBeDefined();
			expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
				project,
			);
			expect(await Promise.all(files.map((file) => readFile(join(root, file))))).toEqual(
				before,
			);
		},
	);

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

	it("keeps returned commit objects isolated from authoritative repository state", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const commit = await Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: {
					...requireConfigItem(project.config, "water"),
					title: "Clean water",
				},
			}),
		);
		requireConfigItem(commit.config, "water").title = "Mutated response";
		commit.version.major += 1;
		const current = await Effect.runPromise(repository.readProjectFx(project.projectId));
		if (current === null) throw new Error("Project missing after commit.");
		expect(requireConfigItem(current.config, "water").title).toBe("Clean water");
		expect(current?.version).toEqual(project.version);
	});
});
