import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, SubscriptionRef } from "effect";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { match } from "ts-pattern";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";

import { installBuiltEditorGameDirectoryFx } from "~/editor-build/fx/installBuiltEditorGameDirectoryFx";
import { readEditorBuildInstallPlanFn } from "~/editor-build/fn/readEditorBuildInstallPlanFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-build-identity-");
});
afterEach(async () => harness.close());

const setupFn = async (installedMajor?: number) => {
	const fileSystem = Effect.runSync(
		FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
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
	let installed: ReadonlyArray<GameDirectoryDescriptor> =
		installedMajor === undefined
			? []
			: [
					{
						packageId: project.projectId,
						title: "Installed",
						runtime: "mini" as const,
						version: `${installedMajor}.0`,
						contentHash: "a".repeat(64),
						projectRevision: project.revision,
						serakki: SerakkiAppVersion,
						source: "user",
					},
				];
	const consumeFx = vi.fn((path: string) =>
		readGameDirectoryFx({
			input: path,
		}).pipe(
			Effect.map((layout) => {
				const descriptor: GameDirectoryDescriptor = {
					packageId: project.projectId,
					title: "Installed",
					runtime: "mini" as const,
					version: layout.version,
					contentHash: layout.contentHash,
					projectRevision: layout.projectRevision,
					serakki: layout.serakki,
					source: "user",
				};
				installed = [
					descriptor,
				];
				return descriptor;
			}),
			Effect.provide(NodeServices.layer),
		),
	);
	const catalog = Effect.runSync(
		createGameDirectoryCatalogFx({
			listFx: Effect.sync(() => installed),
			installFx: (request) =>
				repository.withProjectBuildPathFx(
					{
						projectId: request.packageId,
						expectedRevision: request.expectedRevision,
						contentHash: request.contentHash,
						requireCurrentProject: true,
					},
					consumeFx,
				),
		}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage)),
	);
	await Effect.runPromise(catalog.refreshFx);
	const replaceFromDiskFn = async () => {
		const path = join(root, "project.json");
		const config = ProjectSchema.parse(JSON.parse(await readFile(path, "utf8")));
		config.config.meta.title = "Replaced content";
		await writeFile(path, JSON.stringify(config));
		return Effect.runPromise(repository.refreshProjectFx(project.projectId));
	};
	return {
		repository,
		project,
		catalog,
		replaceFromDiskFn,
		consumeFx,
		sourceReadFn,
	};
};

it("reuses exact native builds across detached reads and Notes, then installs rebuilt same-marker bytes", async () => {
	const { repository, project, catalog, replaceFromDiskFn, consumeFx, sourceReadFn } =
		await setupFn();
	const artifact = await Effect.runPromise(
		repository.buildProjectFx({
			projectId: project.projectId,
			reuseCurrent: true,
		}),
	);
	await Effect.runPromise(
		installBuiltEditorGameDirectoryFx({
			artifact,
			catalog,
		}),
	);
	const first = Effect.runSync(SubscriptionRef.get(catalog.state));
	if (first.type !== "ready") throw new Error("Missing installed package.");
	expect(first.games[0]?.contentHash).toBe(artifact.contentHash);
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
	await Effect.runPromise(
		installBuiltEditorGameDirectoryFx({
			artifact: rebuilt,
			catalog,
		}),
	);
	expect(sourceReadFn.mock.calls.length).toBeGreaterThan(reads);
	expect(consumeFx).toHaveBeenCalledTimes(2);
	const next = Effect.runSync(SubscriptionRef.get(catalog.state));
	if (next.type !== "ready") throw new Error("Missing installed replacement.");
	expect(next.games[0]?.contentHash).toBe(rebuilt.contentHash);
	expect(next.games[0]?.contentHash).not.toBe(first.games[0]?.contentHash);
	expect(next.games[0]?.projectRevision).toBe(project.revision);
});

it.each([
	"refresh",
	"commit",
	"version",
	"version-return",
] as const)(
	"rejects delayed major confirmation after %s before consuming the artifact",
	async (change) => {
		const { repository, project, catalog, replaceFromDiskFn, consumeFx } = await setupFn(2);
		const artifact = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		const before = Effect.runSync(SubscriptionRef.get(catalog.state));
		if (before.type !== "ready") throw new Error("Missing installed package.");
		const plan = readEditorBuildInstallPlanFn({
			games: before.games,
			artifact,
		});
		if (plan.confirmation === undefined) throw new Error("Expected major confirmation.");
		await match(change)
			.with("refresh", () => replaceFromDiskFn())
			.with("commit", () =>
				Effect.runPromise(
					repository.replaceConfigFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						config: {
							...serializeGameConfigFn(project.config),
							meta: {
								...project.config.meta,
								title: "Changed",
							},
						},
					}),
				),
			)
			.with("version", "version-return", async () => {
				await Effect.runPromise(
					repository.saveBuildVersionFx({
						projectId: project.projectId,
						version: {
							major: 3,
							minor: 0,
						},
					}),
				);
				if (change !== "version-return") return;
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
		await expect(
			Effect.runPromise(
				installBuiltEditorGameDirectoryFx({
					artifact,
					confirmation: plan.confirmation,
					catalog,
				}),
			),
		).rejects.toMatchObject({
			operation: "read-project-build",
			cause: expect.objectContaining({
				message:
					"The selected Editor build no longer matches the current project. Build again.",
			}),
		});
		expect(consumeFx).not.toHaveBeenCalled();
		expect(Effect.runSync(SubscriptionRef.get(catalog.state))).toEqual(before);
		// Export still pins the exact old bytes; it does not admit installation into the current project.
		await expect(
			Effect.runPromise(
				repository.withProjectBuildPathFx(
					{
						projectId: project.projectId,
						contentHash: artifact.contentHash,
						expectedRevision: artifact.revision,
					},
					() => Effect.succeed("export"),
				),
			),
		).resolves.toBe("export");
	},
);
