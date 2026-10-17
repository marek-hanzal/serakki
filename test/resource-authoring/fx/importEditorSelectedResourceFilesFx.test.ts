import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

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
	it("imports a rectangular PNG into Images without changing its dimensions or decoded pixels", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const bytes = await sharp({
			create: {
				width: 12,
				height: 8,
				channels: 4,
				background: {
					r: 240,
					g: 100,
					b: 180,
					alpha: 0.5,
				},
			},
		})
			.png()
			.toBuffer();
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
		expect(await sharp(stored).metadata()).toMatchObject({
			format: "heif",
			compression: "av1",
			width: 12,
			height: 8,
		});
		expect(await sharp(stored).ensureAlpha().raw().toBuffer()).toEqual(
			await sharp(bytes).ensureAlpha().raw().toBuffer(),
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
			expect(await sharp(stored).ensureAlpha().raw().toBuffer()).toEqual(
				await sharp(bytes).ensureAlpha().raw().toBuffer(),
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
		const bytes = await sharp(pixels, {
			raw: {
				width: 2,
				height: 2,
				channels: 4,
			},
		})
			.webp({
				lossless: true,
				exact: true,
			})
			.toBuffer();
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
		expect(await sharp(stored).metadata()).toMatchObject({
			format: "heif",
			compression: "av1",
		});
		expect(await sharp(stored).ensureAlpha().raw().toBuffer()).toEqual(pixels);
		expect(await readFile(source)).toEqual(bytes);
	});
});
