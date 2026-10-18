import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { createTestImage } from "~test/image-processing/testImage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { importEditorResourceFilesFx } from "~electron/main/editor-project/importEditorResourceFilesFx";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { createEditorProjectIpcRepository } from "./ipc/support/createEditorProjectIpcRepository";

let root = "";

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-editor-artwork-"));
});

afterEach(async () => {
	await rm(root, {
		force: true,
		recursive: true,
	});
});

describe("importEditorResourceFilesFx", () => {
	it("passes canonical Music and SFX paths to persistence with fresh import identities", async () => {
		const musicPath = join(root, "Opening Theme.ogg");
		const musicBytes = createTestOggOpusBytesFn();
		await writeFile(musicPath, musicBytes);
		const repository = createEditorProjectIpcRepository();

		await expect(
			Effect.runPromise(
				importEditorResourceFilesFx({
					repository,
					request: {
						files: [
							{
								name: "Opening Theme.ogg",
								path: musicPath,
							},
						],
						projectId: "project-one",
						type: "music",
					},
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		).resolves.toMatchObject({
			resourceUids: [
				expect.any(String),
			],
		});
		expect(repository.upsertResourceFilesFx).toHaveBeenCalledWith({
			projectId: "project-one",
			resources: [
				expect.objectContaining({
					uid: expect.any(String),
					title: "Opening Theme",
					path: musicPath,
					size: musicBytes.byteLength,
					type: "music",
				}),
			],
		});

		const sfxPath = join(root, "Job Start.ogg");
		await writeFile(sfxPath, musicBytes);
		await expect(
			Effect.runPromise(
				importEditorResourceFilesFx({
					repository,
					request: {
						files: [
							{
								name: "Job Start.ogg",
								path: sfxPath,
							},
						],
						projectId: "project-one",
						type: "sfx",
					},
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		).resolves.toMatchObject({
			resourceUids: [
				expect.any(String),
			],
		});
		expect(repository.upsertResourceFilesFx).toHaveBeenLastCalledWith({
			projectId: "project-one",
			resources: [
				expect.objectContaining({
					uid: expect.any(String),
					title: "Job Start",
					path: sfxPath,
					size: musicBytes.byteLength,
					type: "sfx",
				}),
			],
		});
		await Effect.runPromise(
			importEditorResourceFilesFx({
				repository,
				request: {
					files: [
						{
							name: "Opening Theme.ogg",
							path: musicPath,
						},
					],
					projectId: "project-one",
					type: "music",
				},
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const importedIds = vi
			.mocked(repository.upsertResourceFilesFx)
			.mock.calls.map(([request]) => request.resources[0]?.uid);
		expect(new Set(importedIds).size).toBe(3);
		expect(importedIds).not.toContain("opening-theme");
		expect(importedIds).not.toContain("job-start");
	});

	it("accepts a non-square Image by native path while Artwork keeps its square contract", async () => {
		const imagePath = join(root, "hero.png");
		await writeFile(
			imagePath,
			await createTestImage({
				width: 3,
				height: 2,
				format: "png",
				color: [
					255,
					0,
					255,
					255,
				],
			}),
		);
		const repository = createEditorProjectIpcRepository();

		await expect(
			Effect.runPromise(
				importEditorResourceFilesFx({
					repository,
					request: {
						files: [
							{
								name: "Hero.png",
								path: imagePath,
							},
						],
						projectId: "project-one",
						type: "image",
					},
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		).resolves.toMatchObject({
			resourceUids: [
				expect.any(String),
			],
		});
		expect(repository.upsertResourceFilesFx).toHaveBeenCalledWith({
			projectId: "project-one",
			resources: [
				expect.objectContaining({
					uid: expect.any(String),
					path: expect.stringMatching(/\.avif$/u),
					type: "image",
				}),
			],
		});

		await Effect.runPromise(
			importEditorResourceFilesFx({
				repository,
				request: {
					projectId: "project-one",
					type: "image",
					files: [
						{
							name: "Hero.png",
							path: imagePath,
						},
					],
				},
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const imported = vi
			.mocked(repository.upsertResourceFilesFx)
			.mock.calls.map(([request]) => request.resources[0]!);
		expect(new Set(imported.map(({ uid }) => uid)).size).toBe(2);
		expect(imported.map(({ title }) => title)).toEqual([
			"Hero",
			"Hero",
		]);

		await expect(
			Effect.runPromise(
				importEditorResourceFilesFx({
					repository,
					request: {
						files: [
							{
								name: "Hero.png",
								path: imagePath,
							},
						],
						projectId: "project-one",
						type: "artwork",
					},
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		).rejects.toThrow();
		expect(repository.upsertResourceFilesFx).toHaveBeenCalledTimes(2);
	});
});
