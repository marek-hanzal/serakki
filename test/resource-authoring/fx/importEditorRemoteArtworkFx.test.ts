import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { importEditorRemoteArtworkFx } from "~/resource-authoring/fx/importEditorRemoteArtworkFx";
import { downloadEditorArtworkFileFx } from "~/resource-authoring/fx/downloadEditorArtworkFileFx";
import { createTestPngBytes } from "~test/serapack-support/fn/createTestPngBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-mcp-artwork-import-");
});
afterEach(async () => harness.close());

it("imports a ChatGPT file through the canonical Artwork validation and commits a fresh resource", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const bytes = Buffer.from(createTestPngBytes());
	const downloadBytesFx = vi.fn(() => Effect.succeed(bytes));
	const imported = await Effect.runPromise(
		importEditorRemoteArtworkFx({
			input: {
				file: {
					download_url: "https://example.com/temporary-file",
					file_id: "file-stone-wall",
					file_name: "stone-wall.png",
					mime_type: "image/png",
				},
				revision: project.revision,
			},
			projectId: project.projectId,
			repository,
			downloadBytesFx,
		}),
	);
	expect(downloadBytesFx).toHaveBeenCalledExactlyOnceWith("https://example.com/temporary-file");
	expect(imported.resource).toMatchObject({
		type: "artwork",
		title: "Stone Wall",
	});
	expect(imported.resource.uid).not.toBe("file-stone-wall");
	expect(imported.project.revision).toBeGreaterThan(project.revision);
	const saved = await Effect.runPromise(
		repository.readResourceLocationFx({
			projectId: project.projectId,
			resourceUid: imported.resource.uid,
		}),
	);
	if (saved === null) throw new Error("Imported Artwork is missing.");
	expect(saved.path).toMatch(/\.avif$/u);
	expect(
		await sharp(await readFile(saved.path))
			.ensureAlpha()
			.raw()
			.toBuffer(),
	).toEqual(await sharp(bytes).ensureAlpha().raw().toBuffer());
	expect(imported.project.resources).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				uid: imported.resource.uid,
				type: "artwork",
				title: "Stone Wall",
			}),
		]),
	);
});

it("accepts remote AVIF and publishes its exact admitted bytes", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const bytes = await sharp(createTestPngBytes())
		.avif({
			quality: 72,
		})
		.toBuffer();
	const imported = await Effect.runPromise(
		importEditorRemoteArtworkFx({
			input: {
				file: {
					download_url: "https://example.com/temporary-file",
					file_id: "file-avif",
					file_name: "stone.avif",
					mime_type: "image/avif",
				},
				revision: project.revision,
			},
			projectId: project.projectId,
			repository,
			downloadBytesFx: () => Effect.succeed(bytes),
		}),
	);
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

it("rejects a stale revision before download and invalid PNG before changing project files", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const downloadBytesFx = vi.fn(() => Effect.succeed(Buffer.from("not a PNG")));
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
			importEditorRemoteArtworkFx({
				input: {
					...input,
					revision: project.revision - 1,
				},
				projectId: project.projectId,
				repository,
				downloadBytesFx,
			}),
		),
	).rejects.toThrow(/revision changed/u);
	expect(downloadBytesFx).not.toHaveBeenCalled();
	await expect(
		Effect.runPromise(
			importEditorRemoteArtworkFx({
				input,
				projectId: project.projectId,
				repository,
				downloadBytesFx,
			}),
		),
	).rejects.toBeDefined();
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});

it("rejects the import atomically if another Editor write lands during download", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const bytes = Buffer.from(createTestPngBytes());
	const concurrentPath = join(harness.temporaryDirectory, "concurrent.avif");
	const concurrentBytes = await sharp(bytes)
		.avif({
			lossless: true,
			chromaSubsampling: "4:4:4",
		})
		.toBuffer();
	await writeFile(concurrentPath, concurrentBytes);
	await expect(
		Effect.runPromise(
			importEditorRemoteArtworkFx({
				input: {
					file: {
						download_url: "https://example.com/temporary-file",
						file_id: "file-delayed",
						file_name: "delayed.png",
					},
					revision: project.revision,
				},
				projectId: project.projectId,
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
			importEditorRemoteArtworkFx({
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
	).rejects.toThrow(/open Editor project changed/u);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});

it("refuses loopback and non-HTTPS download URLs", async () => {
	await expect(
		Effect.runPromise(downloadEditorArtworkFileFx("https://127.0.0.1/private.png")),
	).rejects.toThrow(/not public/u);
	await expect(
		Effect.runPromise(downloadEditorArtworkFileFx("http://example.com/image.png")),
	).rejects.toThrow(/public HTTPS/u);
});
