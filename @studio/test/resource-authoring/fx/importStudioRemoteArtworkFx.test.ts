import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { createTestImage } from "~test/image-processing/testImage";
import { afterEach, beforeEach, expect, it } from "vitest";

import { importStudioRemoteArtworkFx } from "~studio/resource-authoring/fx/importStudioRemoteArtworkFx";

import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-mcp-artwork-import-");
});
afterEach(async () => harness.close());

it("imports remote AVIF and publishes its exact source bytes", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const bytes = await createTestImage({
		width: 1,
		height: 1,
	});
	const before = await Effect.runPromise(repository.readProjectSnapshotFx(project.projectId));
	if (before === null) throw new Error("Missing project publication.");
	const { value: imported, token } = await Effect.runPromise(
		repository.writeProjectSnapshotFx({
			token: before.authoringToken,
			readProjectIdFn: () => project.projectId,
			writeFx: (lockedProject) =>
				importStudioRemoteArtworkFx({
					file: {
						file_name: "stone.avif",
						mime_type: "image/avif",
					},
					bytes,
					revision: lockedProject.revision,
					projectId: project.projectId,
					isProjectCurrentFn: () => true,
					repository,
				}),
		}),
	);
	expect(token).not.toBe(before.authoringToken);
	expect(
		await Effect.runPromise(repository.readProjectSnapshotFx(project.projectId)),
	).toMatchObject({
		authoringToken: token,
	});
	const saved = await Effect.runPromise(
		repository.readResourceLocationFx({
			projectId: project.projectId,
			resourceUid: imported.resource.uid,
		}),
	);
	if (saved === null) throw new Error("Imported Artwork is missing.");
	expect(saved.path).toMatch(/\.avif$/u);
	expect(await readFile(saved.path)).toEqual(bytes);
});

it("does not import into a project that is no longer open", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	await expect(
		Effect.runPromise(
			importStudioRemoteArtworkFx({
				file: {
					file_name: "switched.png",
				},
				bytes: Buffer.from(createTestPngBytes()),
				revision: project.revision,
				projectId: project.projectId,
				isProjectCurrentFn: () => false,
				repository,
			}),
		),
	).rejects.toThrow(/open Studio project changed/u);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
