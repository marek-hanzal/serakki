import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Effect, FileSystem } from "effect";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { match } from "ts-pattern";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";

import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-build-identity-");
});
afterEach(async () => harness.close());

const setupFn = async () => {
	const fileSystem = Effect.runSync(
		FileSystem.FileSystem.pipe(Effect.provide(TestNodeServicesLayer)),
	);
	const sourceReadFn = vi.fn();
	const repository = await harness.openRepository({
		...fileSystem,
		readFileString: (path, options) =>
			fileSystem.readFileString(path, options).pipe(
				Effect.tap(() =>
					Effect.sync(() => {
						if (path.endsWith("project.json")) sourceReadFn();
					}),
				),
			),
	});
	const project = await harness.createProject(repository, "project-identity");
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Missing project root.");
	const consumeFx = vi.fn((path: string) =>
		readGameDirectoryFx({
			input: path,
		}).pipe(Effect.provide(TestNodeServicesLayer)),
	);
	const readBuiltFx = (artifact: StudioProjectBuildSchema.Type) =>
		artifact.contentHash === undefined
			? Effect.die("Native Build has no content hash.")
			: repository.withProjectBuildPathFx(
					{
						projectId: artifact.projectId,
						contentHash: artifact.contentHash,
						expectedRevision: artifact.revision,
					},
					consumeFx,
				);

	const replaceFromDiskFn = async () => {
		const path = join(root, "project.json");
		const config = ProjectSchema.parse(JSON.parse(await readFile(path, "utf8")));
		config.config.meta.title = "Replaced content";
		await writeFile(path, JSON.stringify(config));
		return (await Effect.runPromise(repository.refreshProjectFx(project.projectId))).project;
	};
	return {
		repository,
		project,
		readBuiltFx,
		replaceFromDiskFn,
		consumeFx,
		sourceReadFn,
	};
};

it("reuses exact native builds across detached reads and Notes, then reads rebuilt same-marker bytes", async () => {
	const { repository, project, readBuiltFx, replaceFromDiskFn, consumeFx, sourceReadFn } =
		await setupFn();
	const artifact = await Effect.runPromise(
		repository.buildProjectFx({
			projectId: project.projectId,
			reuseCurrent: true,
		}),
	);
	const first = await Effect.runPromise(readBuiltFx(artifact));
	expect(first.contentHash).toBe(artifact.contentHash);
	const reads = sourceReadFn.mock.calls.length;
	expect(reads).toBeGreaterThan(0);
	await Effect.runPromise(repository.readProjectFx(project.projectId));
	await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Note",
			itemUids: [],
			resourceUids: [],
		}),
	);
	const reused = await Effect.runPromise(
		repository.buildProjectFx({
			projectId: project.projectId,
			reuseCurrent: true,
		}),
	);
	expect(reused).toEqual(artifact);
	expect(sourceReadFn).toHaveBeenCalledTimes(reads);
	expect(consumeFx).toHaveBeenCalledTimes(1);
	const fresh = await replaceFromDiskFn();
	expect(fresh.revision).toBe(project.revision);
	const rebuilt = await Effect.runPromise(
		repository.buildProjectFx({
			projectId: project.projectId,
			reuseCurrent: true,
		}),
	);
	const next = await Effect.runPromise(readBuiltFx(rebuilt));
	expect(sourceReadFn.mock.calls.length).toBeGreaterThan(reads);
	expect(consumeFx).toHaveBeenCalledTimes(2);
	expect(next.contentHash).toBe(rebuilt.contentHash);
	expect(next.contentHash).not.toBe(first.contentHash);
	expect(rebuilt.pack.projectRevision).toBe(project.revision);
});

it.each([
	"refresh",
	"version-return",
] as const)("pins an existing built artifact after %s", async (change) => {
	const { repository, project, replaceFromDiskFn, consumeFx } = await setupFn();
	const artifact = await Effect.runPromise(
		repository.buildProjectFx({
			projectId: project.projectId,
		}),
	);
	const contentHash = artifact.contentHash;
	if (contentHash === undefined) throw new Error("Native Build has no content hash.");
	await match(change)
		.with("refresh", () => replaceFromDiskFn())
		.with("version-return", async () => {
			await Effect.runPromise(
				repository.saveBuildVersionFx({
					projectId: project.projectId,
					version: {
						major: 3,
						minor: 0,
					},
				}),
			);
			await Effect.runPromise(
				repository.saveBuildVersionFx({
					projectId: project.projectId,
					version: project.version,
				}),
			);
			expect(
				(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.version,
			).toEqual(project.version);
		})
		.exhaustive();
	expect(consumeFx).not.toHaveBeenCalled();
	// A saved export pins exact built bytes independently of a newer source publication.
	await expect(
		Effect.runPromise(
			repository.withProjectBuildPathFx(
				{
					projectId: project.projectId,
					contentHash,
					expectedRevision: artifact.revision,
				},
				() => Effect.succeed("export"),
			),
		),
	).resolves.toBe("export");
});
