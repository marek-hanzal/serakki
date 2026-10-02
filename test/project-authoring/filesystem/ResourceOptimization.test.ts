import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-fs-resource-optimize-");
});

afterEach(async () => harness.close());

const createDirtyWebp = () =>
	sharp(Uint8Array.of(200, 100, 50, 0, 20, 40, 60, 255), {
		raw: {
			channels: 4,
			height: 1,
			width: 2,
		},
	})
		.webp({
			lossless: true,
			exact: true,
			effort: 0,
		})
		.withMetadata()
		.toBuffer();

describe("filesystem Editor WebP optimization", () => {
	it("rewrites selected Artwork without touching general Images", async () => {
		const dirtyWebp = await createDirtyWebp();
		const repository = await harness.openRepository();
		const created = await Effect.runPromise(
			repository.createProjectFx({
				version: parseVersionFn(editorTestPayload.version),
				config: editorTestPayload.config,
				resources: editorTestPayload.resources.map((resource) => ({
					...resource,
					bytes: new Uint8Array(dirtyWebp),
				})),
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
		if (root === null) throw new Error("Managed project root missing.");
		const progress: Array<{
			readonly completedResourceCount: number;
			readonly phase: "optimizing" | "saving";
			readonly totalResourceCount: number;
		}> = [];

		const result = await Effect.runPromise(
			repository.optimizeResourcesFx({
				expectedRevision: created.revision,
				onProgressFn: (value) => progress.push(value),
				projectId: created.projectId,
				resourceUids: [
					"item-water",
				],
				type: "artwork",
			}),
		);

		expect(result.optimizedResourceCount).toBe(1);
		expect(result.processedResourceCount).toBe(1);
		expect(progress).toEqual([
			{
				completedResourceCount: 0,
				phase: "optimizing",
				totalResourceCount: 1,
			},
			{
				completedResourceCount: 1,
				phase: "optimizing",
				totalResourceCount: 1,
			},
			{
				completedResourceCount: 1,
				phase: "saving",
				totalResourceCount: 1,
			},
		]);
		expect(result.optimizedBytes).toBeLessThan(result.originalBytes);
		expect(result.project.revision).toBeGreaterThan(created.revision);
		expect(new Uint8Array(await readFile(join(root, "image/hero.webp")))).toEqual(
			new Uint8Array(dirtyWebp),
		);
		for (const [resourceUid, source] of [
			[
				"item-water",
				"artwork/item-water.webp",
			],
		] as const) {
			const bytes = await readFile(join(root, source));
			const metadata = await sharp(bytes).metadata();
			const decoded = await sharp(bytes).ensureAlpha().raw().toBuffer();
			expect(metadata).toMatchObject({
				channels: 4,
				height: 1,
				width: 2,
			});
			expect(decoded).toEqual(Buffer.from(Uint8Array.of(200, 100, 50, 0, 20, 40, 60, 255)));
			expect(result.project.resources.find(({ uid }) => uid === resourceUid)).toEqual({
				uid: resourceUid,
				type: "artwork",
				title: resourceUid,
				size: bytes.byteLength,
				version: expect.any(String),
			});
			expect(
				result.project.resources.find(({ uid }) => uid === resourceUid)?.version,
			).not.toBe(created.resources.find(({ uid }) => uid === resourceUid)?.version);
		}

		await expect(
			Effect.runPromise(
				repository.optimizeResourcesFx({
					expectedRevision: created.revision,
					projectId: created.projectId,
					resourceUids: [
						"hero",
						"item-water",
					],
					type: "artwork",
				}),
			),
		).rejects.toThrow(
			`changed from revision ${created.revision} to ${result.project.revision}`,
		);
	});

	it("rewrites only the explicitly selected resource", async () => {
		const dirtyWebp = await createDirtyWebp();
		const repository = await harness.openRepository();
		const created = await Effect.runPromise(
			repository.createProjectFx({
				version: parseVersionFn(editorTestPayload.version),
				config: editorTestPayload.config,
				resources: editorTestPayload.resources.map((resource) => ({
					...resource,
					bytes: new Uint8Array(dirtyWebp),
				})),
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
		if (root === null) throw new Error("Managed project root missing.");

		const result = await Effect.runPromise(
			repository.optimizeResourcesFx({
				expectedRevision: created.revision,
				projectId: created.projectId,
				resourceUids: [
					"item-water",
				],
				type: "artwork",
			}),
		);

		expect(result).toMatchObject({
			optimizedResourceCount: 1,
			processedResourceCount: 1,
		});
		expect(new Uint8Array(await readFile(join(root, "image/hero.webp")))).toEqual(
			new Uint8Array(dirtyWebp),
		);
		expect(
			await sharp(await readFile(join(root, "artwork/item-water.webp")))
				.ensureAlpha()
				.raw()
				.toBuffer(),
		).toEqual(Buffer.from(Uint8Array.of(200, 100, 50, 0, 20, 40, 60, 255)));
	});
});
