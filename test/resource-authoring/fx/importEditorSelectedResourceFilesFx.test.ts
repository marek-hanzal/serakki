import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";
import { createTestPngBytes } from "~test/serapack-support/fn/createTestPngBytes";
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
		const stored = await readFile(join(root, "image", `${resource?.uid}.webp`));
		expect(await sharp(stored).metadata()).toMatchObject({
			format: "webp",
			width: 12,
			height: 8,
		});
		expect(await sharp(stored).ensureAlpha().raw().toBuffer()).toEqual(
			await sharp(bytes).ensureAlpha().raw().toBuffer(),
		);
		expect(
			JSON.parse(await readFile(join(root, "image", `${resource?.uid}.json`), "utf8")),
		).toEqual({
			title: "Mini Hero",
		});
	});

	it("imports repeated artwork names with separate UIDs and paired titles", async () => {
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
		for (const { uid, title } of imported.resources) {
			expect(title).toBe("Little Gem");
			const stored = await readFile(join(root, "artwork", `${uid}.webp`));
			expect(await sharp(stored).ensureAlpha().raw().toBuffer()).toEqual(
				await sharp(bytes).ensureAlpha().raw().toBuffer(),
			);
			expect(
				JSON.parse(await readFile(join(root, "artwork", `${uid}.json`), "utf8")),
			).toEqual({
				title: "Little Gem",
			});
		}
	});
});
