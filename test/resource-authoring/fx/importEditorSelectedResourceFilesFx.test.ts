import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { createTestImage, readTestImage, squareWebp } from "~test/image-processing/testImage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-editor-cli-import-");
});
afterEach(async () => harness.close());

describe("explicit Editor file import", () => {
	it("rejects 65 selected files before reading the project or admitting any file", async () => {
		const repository = await harness.openRepository();
		const readProjectFx = vi.fn(() =>
			Effect.die("Oversized selection must not read the project."),
		);
		const upsertResourceFilesFx = vi.fn(() =>
			Effect.die("Oversized selection must not publish files."),
		);
		await expect(
			Effect.runPromise(
				importEditorSelectedResourceFilesFx({
					files: Array.from(
						{
							length: 65,
						},
						(_, index) => ({
							name: `${index}.png`,
							path: join(
								harness.temporaryDirectory,
								"does-not-exist",
								`${index}.png`,
							),
						}),
					),
					projectId: "unread-project",
					repository: {
						...repository,
						readProjectFx,
						upsertResourceFilesFx,
					},
					type: "image",
				}),
			),
		).rejects.toThrow(/64/u);
		expect(readProjectFx).not.toHaveBeenCalled();
		expect(upsertResourceFilesFx).not.toHaveBeenCalled();
	});

	it("imports a rectangular PNG into Images without changing its dimensions or decoded pixels", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const bytes = await createTestImage({
			width: 12,
			height: 8,
			format: "png",
			color: [
				240,
				100,
				180,
				128,
			],
		});
		const source = join(harness.temporaryDirectory, "mini-hero.png");
		await writeFile(source, bytes);
		const imported = await Effect.runPromise(
			importEditorSelectedResourceFilesFx({
				files: [
					{
						name: "mini-hero.png",
						path: source,
					},
				],
				projectId: project.projectId,
				repository,
				type: "image",
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Missing project root.");
		expect(imported.resources).toHaveLength(1);
		const resource = imported.resources[0];
		expect(resource?.type).toBe("image");
		await Effect.runPromise(repository.awaitIdleFx);
		const stored = await readFile(join(root, "image", `${resource?.uid}.avif`));
		expect(await readTestImage(stored)).toMatchObject({
			width: 12,
			height: 8,
		});
		expect((await readTestImage(stored)).bytes).toEqual(
			(await readTestImage(bytes, "png")).bytes,
		);
		const snapshot = ProjectSchema.parse(
			JSON.parse(await readFile(join(root, "project.json"), "utf8")),
		);
		expect(snapshot.resources).toContainEqual({
			uid: resource?.uid,
			type: "image",
			title: "Mini Hero",
		});
	});

	it("imports repeated artwork names with separate UIDs and snapshot titles", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const bytes = createTestPngBytes();
		const sourceA = join(harness.temporaryDirectory, "first", "little-gem.png");
		const sourceB = join(harness.temporaryDirectory, "second", "little-gem.png");
		await Promise.all([
			mkdir(join(harness.temporaryDirectory, "first")),
			mkdir(join(harness.temporaryDirectory, "second")),
		]);
		await Promise.all([
			writeFile(sourceA, bytes),
			writeFile(sourceB, bytes),
		]);
		const imported = await Effect.runPromise(
			importEditorSelectedResourceFilesFx({
				files: [
					{
						name: "little-gem.png",
						path: sourceA,
					},
					{
						name: "little-gem.png",
						path: sourceB,
					},
				],
				projectId: project.projectId,
				repository,
				type: "artwork",
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Missing project root.");
		expect(new Set(imported.resources.map(({ uid }) => uid)).size).toBe(2);
		await Effect.runPromise(repository.awaitIdleFx);
		const snapshot = ProjectSchema.parse(
			JSON.parse(await readFile(join(root, "project.json"), "utf8")),
		);
		for (const { uid, title } of imported.resources) {
			expect(title).toBe("Little Gem");
			const stored = await readFile(join(root, "artwork", `${uid}.avif`));
			expect((await readTestImage(stored)).bytes).toEqual(
				(await readTestImage(bytes, "png")).bytes,
			);
			expect(snapshot.resources).toContainEqual({
				uid,
				type: "artwork",
				title: "Little Gem",
			});
		}
	});
	it("converts WebP ingress to the canonical AVIF file while preserving decoded pixels", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const pixels = Buffer.from([
			200,
			100,
			50,
			0,
			20,
			40,
			60,
			128,
			90,
			80,
			70,
			255,
			60,
			50,
			40,
			64,
		]);
		const bytes = squareWebp;
		const source = join(harness.temporaryDirectory, "gem.webp");
		await writeFile(source, bytes);
		const imported = await Effect.runPromise(
			importEditorSelectedResourceFilesFx({
				files: [
					{
						name: "gem.webp",
						path: source,
					},
				],
				projectId: project.projectId,
				repository,
				type: "artwork",
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Missing project root.");
		await Effect.runPromise(repository.awaitIdleFx);
		const stored = await readFile(join(root, "artwork", `${imported.resources[0]?.uid}.avif`));
		expect(await readTestImage(stored)).toMatchObject({
			width: 2,
			height: 2,
		});
		expect((await readTestImage(stored)).bytes).toEqual(pixels);
		expect(await readFile(source)).toEqual(bytes);
	});
});
