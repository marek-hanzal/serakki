import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { UnusedSerapackStorage } from "~test/support/UnusedSerapackStorage";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, SubscriptionRef } from "effect";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameFileSchema } from "~/game-config-source/schema/GameFileSchema";

import { installBuiltEditorSerapackFx } from "~/editor-build/fx/installBuiltEditorSerapackFx";
import { readEditorBuildInstallPlanFn } from "~/editor-build/fn/readEditorBuildInstallPlanFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createSerapackCatalogFx } from "~/serapack-catalog/fx/createSerapackCatalogFx";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import type { SerapackDescriptor } from "~/serapack-catalog/type/SerapackDescriptor";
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
						if (path.endsWith("game.json")) sourceReadFn();
					}),
				),
			),
	});
	const project = await harness.createProject(repository, "project-identity");
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Missing project root.");
	let installed: ReadonlyArray<SerapackDescriptor> =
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
						provenance: {
							type: "community",
						},
					},
				];
	const consumeFx = vi.fn((path: string) =>
		readSerapackFileLayoutFx(path).pipe(
			Effect.map((layout) => {
				const descriptor: SerapackDescriptor = {
					packageId: project.projectId,
					title: "Installed",
					runtime: "mini" as const,
					version: layout.manifest.version,
					contentHash: layout.contentHash,
					projectRevision: layout.manifest.projectRevision,
					serakki: layout.manifest.serakki,
					source: "user",
					provenance: {
						type: "community",
					},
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
		createSerapackCatalogFx({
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
		}).pipe(Effect.provideService(SerapackStorage, UnusedSerapackStorage)),
	);
	await Effect.runPromise(catalog.refreshFx);
	const replaceFromDiskFn = async () => {
		const path = join(root, "game.json");
		const config = GameFileSchema.parse(JSON.parse(await readFile(path, "utf8")));
		config.meta.title = "Replaced content";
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
		installBuiltEditorSerapackFx({
			artifact,
			catalog,
		}),
	);
	const first = Effect.runSync(SubscriptionRef.get(catalog.state));
	if (first.type !== "ready") throw new Error("Missing installed package.");
	expect(first.serapacks[0]?.contentHash).toBe(artifact.contentHash);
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
		installBuiltEditorSerapackFx({
			artifact: rebuilt,
			catalog,
		}),
	);
	expect(sourceReadFn.mock.calls.length).toBeGreaterThan(reads);
	expect(consumeFx).toHaveBeenCalledTimes(2);
	const next = Effect.runSync(SubscriptionRef.get(catalog.state));
	if (next.type !== "ready") throw new Error("Missing installed replacement.");
	expect(next.serapacks[0]?.contentHash).toBe(rebuilt.contentHash);
	expect(next.serapacks[0]?.contentHash).not.toBe(first.serapacks[0]?.contentHash);
	expect(next.serapacks[0]?.projectRevision).toBe(project.revision);
});

it.each([
	"refresh",
	"commit",
	"version",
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
			serapacks: before.serapacks,
			artifact,
		});
		if (plan.confirmation === undefined) throw new Error("Expected major confirmation.");
		if (change === "refresh") await replaceFromDiskFn();
		if (change === "commit")
			await Effect.runPromise(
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
			);
		if (change === "version")
			await Effect.runPromise(
				repository.saveBuildVersionFx({
					projectId: project.projectId,
					version: {
						major: 3,
						minor: 0,
					},
				}),
			);
		await expect(
			Effect.runPromise(
				installBuiltEditorSerapackFx({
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
