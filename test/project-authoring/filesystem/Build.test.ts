import * as NodeServices from "@effect/platform-node/NodeServices";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { Effect } from "effect";
import { readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createTestAvifBytes,
	createAlternateTestAvifBytes,
} from "~/../test/game-directory-support/fn/createTestAvifBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";

let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-fs-project-build-");
});

afterEach(async () => harness.close());

describe("filesystem Studio project build", () => {
	it("builds after replacing an early-sorting resource and adding earlier Artwork without Refresh", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const alternateHero = createAlternateTestAvifBytes();
		const alternateHeroPath = join(harness.temporaryDirectory, "alternate-hero.avif");
		const artwork = createTestAvifBytes();
		const artworkPath = join(harness.temporaryDirectory, "aa.avif");
		await Promise.all([
			writeFile(alternateHeroPath, alternateHero),
			writeFile(artworkPath, artwork),
		]);
		await Effect.runPromise(
			repository.replaceResourceFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid: "hero",
				resource: {
					uid: "hero",
					type: "image",
					title: "hero",
					path: alternateHeroPath,
					size: alternateHero.byteLength,
				},
			}),
		);
		const updated = await Effect.runPromise(
			repository.upsertResourceFilesFx({
				projectId: project.projectId,
				resources: [
					{
						uid: "aa",
						type: "artwork",
						title: "aa",
						path: artworkPath,
						size: artwork.byteLength,
					},
				],
			}),
		);
		await expect(
			Effect.runPromise(
				repository.buildProjectFx({
					projectId: project.projectId,
				}),
			),
		).resolves.toMatchObject({
			revision: updated.revision,
			version: "1.0",
		});
		expect(updated.resources.map(({ uid }) => uid)).toEqual([
			"aa",
			"hero",
			"item-water",
		]);
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(
			(await Effect.runPromise(reopened.readProjectFx(project.projectId)))?.resources,
		).toMatchObject(
			updated.resources.map(({ version: _version, pack, ...resource }) => ({
				...resource,
				...(pack === undefined
					? {}
					: {
							pack: {
								size: pack.size,
							},
						}),
			})),
		);
	});

	it("publishes a verified portable directory with the requested artifact hash", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository, "project.build");
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Project root is missing.");
		const artifact = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);

		expect(artifact).toMatchObject({
			projectId: "project.build",
			revision: project.revision,
		});
		expect((await readdir(join(root, "build"))).sort()).toEqual([
			"hero.avif",
			"item-water.avif",
			"pack.json",
		]);
		expect(await readFile(join(root, ".gitignore"), "utf8")).toContain("/build/\n");
		const content = await Effect.runPromise(
			repository.withProjectBuildPathFx(
				{
					projectId: project.projectId,
					expectedRevision: artifact.revision,
					contentHash: artifact.contentHash,
				},
				(path) =>
					readGameDirectoryFx({
						input: path,
					}).pipe(Effect.provide(NodeServices.layer)),
			),
		);
		expect(content.contentHash).toBe(artifact.contentHash);
	});

	it("rejects changed artifact bytes without editing the project gitignore", async () => {
		const root = await harness.createExternalProject("project-tamper");
		await writeFile(join(root, ".gitignore"), "custom-output/\n");
		const repository = await harness.openRepository();
		const project = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		const artifact = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		await writeFile(join(root, "build", "hero.avif"), "changed image bytes");

		await expect(
			Effect.runPromise(
				repository.withProjectBuildPathFx(
					{
						projectId: project.projectId,
						expectedRevision: artifact.revision,
						contentHash: artifact.contentHash,
					},
					() => Effect.void,
				),
			),
		).rejects.toMatchObject({
			operation: "read-project-build",
			cause: expect.objectContaining({
				message: "Built resource hero differs from its pack.",
			}),
		});
		expect(await readFile(join(root, ".gitignore"), "utf8")).toBe("custom-output/\n");
	});

	it("preserves blocking diagnostics with project-relative provenance", async () => {
		const root = await harness.createExternalProject("project-invalid-resource");
		await unlink(join(root, "artwork", "item-water.avif"));
		const target = join(root, "project.json");
		const snapshot = JSON.parse(await readFile(target, "utf8"));
		snapshot.resources = snapshot.resources.filter(
			(resource: { uid: string }) => resource.uid !== "item-water",
		);
		await writeFile(target, JSON.stringify(snapshot));
		const repository = await harness.openRepository();
		const project = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);

		await expect(
			Effect.runPromise(
				repository.buildProjectFx({
					projectId: project.projectId,
				}),
			),
		).rejects.toMatchObject({
			operation: "build-project",
			diagnostics: [
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ResourceMissing,
					source: "project.json",
				}),
			],
		});
	});

	it("builds the accepted memory snapshot while external source changes wait for explicit Refresh", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository, "project.external-change");
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Missing root.");
		const target = join(root, "project.json");
		await writeFile(target, "{ externally broken JSON");
		const artifact = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		const payload = await Effect.runPromise(
			readGameDirectoryFx({
				input: join(root, "build"),
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		expect(payload.config.meta.title).toBe(project.title);
		expect(artifact.revision).toBe(project.revision);
		expect(JSON.parse(await readFile(target, "utf8")).config.meta.title).toBe(project.title);
	});
});
