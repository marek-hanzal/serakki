import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, FileSystem } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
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
	it("retains a readable exhausted revision and rejects the next Save before files or publication change", async () => {
		const root = await harness.createExternalProject("revision-exhaustion");
		const markerPath = join(root, "project.json");
		const marker = GameProjectManifestSchema.parse(
			JSON.parse(await readFile(markerPath, "utf8")),
		);
		await writeFile(
			markerPath,
			JSON.stringify({
				...marker,
				revision: Number.MAX_SAFE_INTEGER - 1,
			}),
		);
		const nativeFileSystem = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const writeFn = vi.fn(nativeFileSystem.writeFile);
		const writeStringFn = vi.fn(nativeFileSystem.writeFileString);
		const removeFn = vi.fn(nativeFileSystem.remove);
		const fileSystem: FileSystem.FileSystem = {
			...nativeFileSystem,
			writeFile: writeFn,
			writeFileString: writeStringFn,
			remove: removeFn,
		};
		const first = await harness.openRepository(fileSystem);
		const project = await Effect.runPromise(
			first.openProjectFx({
				root,
			}),
		);
		const finalCommit = await Effect.runPromise(
			first.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: {
					...requireConfigItem(project.config, "water"),
					title: "Final revision",
				},
			}),
		);
		expect(finalCommit.revision).toBe(Number.MAX_SAFE_INTEGER);
		expect(ProjectCommitPayloadSchema.parse(serializeProjectFn(finalCommit)).revision).toBe(
			Number.MAX_SAFE_INTEGER,
		);
		await harness.closeRepository(first);
		const repository = await harness.openRepository(fileSystem);
		const accepted = await Effect.runPromise(repository.readProjectFx(project.projectId));
		if (accepted === null) throw new Error("Exhausted revision must remain readable.");
		expect(accepted.revision).toBe(Number.MAX_SAFE_INTEGER);
		const publication = await Effect.runPromise(
			repository.readProjectSnapshotFx(project.projectId),
		);
		if (publication?.status !== "changed") throw new Error("Missing admitted publication.");
		const targets = [
			markerPath,
			join(root, "items", "water.json"),
			join(root, "game.json"),
		];
		const bytes = await Promise.all(targets.map((target) => readFile(target)));
		writeFn.mockClear();
		writeStringFn.mockClear();
		removeFn.mockClear();
		const rejected = await Effect.runPromise(
			repository
				.upsertItemFx({
					projectId: accepted.projectId,
					expectedRevision: accepted.revision,
					item: {
						...requireConfigItem(accepted.config, "water"),
						title: "Rejected revision",
					},
				})
				.pipe(Effect.result),
		);
		if (rejected._tag !== "Failure") throw new Error("Expected revision exhaustion.");
		expect(rejected.failure).toBeInstanceOf(ProjectRepositoryError);
		expect(rejected.failure.operation).toBe("upsert-item");
		expect(rejected.failure.cause).toBeUndefined();
		expect(await Effect.runPromise(repository.readProjectFx(accepted.projectId))).toEqual(
			accepted,
		);
		expect(
			await Effect.runPromise(
				repository.readProjectSnapshotFx(accepted.projectId, publication.token),
			),
		).toEqual({
			status: "unchanged",
			token: publication.token,
		});
		expect(writeFn).not.toHaveBeenCalled();
		expect(writeStringFn).not.toHaveBeenCalled();
		expect(removeFn).not.toHaveBeenCalled();
		expect(await Promise.all(targets.map((target) => readFile(target)))).toEqual(bytes);
	});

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
