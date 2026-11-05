import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { createTestImage } from "~test/image-processing/testImage";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { importStudioRemoteArtworkFx } from "~/resource-authoring/fx/importStudioRemoteArtworkFx";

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
	if (before?.status !== "changed") throw new Error("Missing project publication.");
	const { value: imported, token } = await Effect.runPromise(
		repository.writeProjectSnapshotFx({
			token: before.authoringToken,
			readProjectIdFn: () => project.projectId,
			writeFx: (lockedProject) =>
				importStudioRemoteArtworkFx({
					input: {
						file: {
							download_url: "https://example.com/temporary-file",
							file_id: "file-avif",
							file_name: "stone.avif",
							mime_type: "image/avif",
						},
						revision: lockedProject.revision,
					},
					projectId: project.projectId,
					isProjectCurrentFn: () => true,
					repository,
					downloadBytesFx: () => Effect.succeed(bytes),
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

it("rejects a stale revision before downloading or changing project files", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const downloadBytesFx = vi.fn(() => Effect.succeed(Buffer.from(createTestPngBytes())));
	const input = {
		file: {
			download_url: "https://example.com/temporary-file",
			file_id: "file-invalid",
			file_name: "invalid.png",
		},
		revision: project.revision,
	};
	await expect(
		Effect.runPromise(
			importStudioRemoteArtworkFx({
				input: {
					...input,
					revision: project.revision - 1,
				},
				projectId: project.projectId,
				isProjectCurrentFn: () => true,
				repository,
				downloadBytesFx,
			}),
		),
	).rejects.toThrow(/revision changed/u);
	expect(downloadBytesFx).not.toHaveBeenCalled();

	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});

it("rejects the import atomically if another Studio write lands during download", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const bytes = Buffer.from(createTestPngBytes());
	const concurrentPath = join(harness.temporaryDirectory, "concurrent.avif");
	const concurrentBytes = await createTestImage({
		width: 1,
		height: 1,
	});
	await writeFile(concurrentPath, concurrentBytes);
	await expect(
		Effect.runPromise(
			importStudioRemoteArtworkFx({
				input: {
					file: {
						download_url: "https://example.com/temporary-file",
						file_id: "file-delayed",
						file_name: "delayed.png",
					},
					revision: project.revision,
				},
				projectId: project.projectId,
				isProjectCurrentFn: () => true,
				repository,
				downloadBytesFx: () =>
					repository
						.upsertResourceFilesFx({
							projectId: project.projectId,
							resources: [
								{
									uid: "concurrent-resource",
									type: "artwork",
									title: "Concurrent",
									path: concurrentPath,
									size: concurrentBytes.byteLength,
								},
							],
						})
						.pipe(Effect.as(bytes)),
			}),
		),
	).rejects.toBeDefined();
	const current = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(current?.resources.filter(({ uid }) => uid === "concurrent-resource")).toHaveLength(1);
	expect(current?.resources.some(({ title }) => title === "Delayed")).toBe(false);
});

it("does not import into a project that was closed while its file was downloading", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const bytes = Buffer.from(createTestPngBytes());
	let currentProjectId: string | undefined = project.projectId;
	await expect(
		Effect.runPromise(
			importStudioRemoteArtworkFx({
				input: {
					file: {
						download_url: "https://example.com/temporary-file",
						file_id: "file-switched",
						file_name: "switched.png",
					},
					revision: project.revision,
				},
				projectId: project.projectId,
				isProjectCurrentFn: () => currentProjectId === project.projectId,
				repository,
				downloadBytesFx: () =>
					Effect.sync(() => {
						currentProjectId = undefined;
						return bytes;
					}),
			}),
		),
	).rejects.toThrow(/open Studio project changed/u);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
