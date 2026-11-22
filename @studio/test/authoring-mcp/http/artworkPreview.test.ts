import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { createTestImage, readTestImage } from "~test/image-processing/testImage";
import { afterEach, expect, it } from "vitest";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns Artwork preview and atlas PNG bytes for the collection page", async () => {
	const largeArtworkId = 6001;
	const smallArtworkId = 6002;
	const { client, project, repository } = await createMcpHarness({
		project: {
			config: studioTestConfig,
			resources: [],
		},
	});
	const directory = await mkdtemp(join(tmpdir(), "serakki-artwork-preview-"));
	registerMcpCleanup(() =>
		rm(directory, {
			recursive: true,
			force: true,
		}),
	);
	const source = join(directory, "large.avif");
	const sourceBytes = await createTestImage({
		width: 8,
		height: 8,
		format: "avif",
		color: [
			120,
			40,
			80,
			128,
		],
	});
	await writeFile(source, sourceBytes);
	const smallSource = join(directory, "small.avif");
	const smallBytes = await createTestImage({
		width: 4,
		height: 4,
		format: "avif",
		color: [
			20,
			180,
			40,
			255,
		],
	});
	await writeFile(smallSource, smallBytes);
	await Effect.runPromise(
		repository.upsertResourceFilesFx({
			projectId: project.projectId,
			resources: [
				{
					uid: largeArtworkId,
					type: "artwork",
					title: "Large Artwork",
					path: source,
					size: sourceBytes.byteLength,
				},
				{
					uid: smallArtworkId,
					type: "artwork",
					title: 'Small Artwork "small-artwork',
					path: smallSource,
					size: smallBytes.byteLength,
				},
				{
					uid: 6003,
					type: "image",
					title: "General Image",
					path: source,
					size: sourceBytes.byteLength,
				},
			],
		}),
	);
	const result = await client.callTool({
		name: "artwork_preview",
		arguments: {
			artworkId: largeArtworkId,
		},
	});
	expect(result.isError).not.toBe(true);
	const image = result.content.find((entry) => entry.type === "image");
	if (image?.type !== "image") throw new Error("Expected MCP image bytes.");
	await readTestImage(Buffer.from(image.data, "base64"), "png");
	const readCollectionResult = (collection: Awaited<ReturnType<typeof client.callTool>>) => {
		const block = collection.content[0];
		if (collection.isError || block?.type !== "text") throw new Error("Missing Artwork page.");
		return {
			text: block.text,
			structuredContent: collection.structuredContent,
		};
	};
	const readCollection = (args: Record<string, unknown>) =>
		client
			.callTool({
				name: "artwork_collection",
				arguments: args,
			})
			.then(readCollectionResult);
	const readPreview = ({
		text,
		structuredContent,
	}: Awaited<ReturnType<typeof readCollection>>) => {
		const calls = [
			...text.matchAll(/^Preview: artwork_atlas\((.+)\)$/gmu),
		];
		expect(calls).toHaveLength(1);
		const encoded = calls[0]?.[1];
		if (encoded === undefined) throw new Error("Missing Artwork atlas call.");
		if (
			!isMatching(
				{
					preview: {
						name: "artwork_atlas",
						arguments: P.record(P.string, P.unknown),
					},
				},
				structuredContent,
			)
		)
			throw new Error("Missing structured Artwork atlas call.");
		const { preview } = structuredContent;
		expect(JSON.parse(encoded)).toEqual(preview.arguments);
		return preview;
	};
	const readPageIds = (text: string) =>
		[
			...text.matchAll(/^  UID: (.+)$/gmu),
		].map(([, uid]) => IdSchema.parse(Number(uid)));
	const collection = await readCollection({});
	const pageIds = readPageIds(collection.text);
	const preview = readPreview(collection);
	expect(pageIds).toHaveLength(2);
	expect(pageIds).toEqual(
		expect.arrayContaining([
			largeArtworkId,
			smallArtworkId,
		]),
	);
	expect(preview.arguments).toEqual({
		artworks: pageIds.map((artworkId) => ({
			artworkId,
		})),
	});
	const atlasResult = await client.callTool(preview);
	expect(atlasResult.isError).not.toBe(true);
	const atlasImage = atlasResult.content.find((entry) => entry.type === "image");
	if (atlasImage?.type !== "image") throw new Error("Expected MCP atlas bytes.");
	const atlasBytes = Buffer.from(atlasImage.data, "base64");
	const atlas = await readTestImage(atlasBytes, "png");
	expect([
		atlas.width,
		atlas.height,
	]).toEqual([
		520,
		256,
	]);
	expect(atlas.bytes[(128 * atlas.width + 260) * 4 + 3]).toBe(0);
	expect(atlas.bytes[128 * atlas.width * 4 + 3]).toBeGreaterThan(0);
	const cellCenter = 128;
	const cellStride = 264;
	for (const [index, artworkId] of pageIds.entries()) {
		const offset = (cellCenter * atlas.width + index * cellStride + cellCenter) * 4;
		const [red, green] = atlas.bytes.subarray(offset, offset + 2);
		expect(Math.sign(red - green)).toBe(artworkId === largeArtworkId ? 1 : -1);
		expect(atlas.bytes[offset + 3]).toBe(artworkId === largeArtworkId ? 128 : 255);
	}
	const secondPage = await readCollection({
		query: "AVIF",
		filter: "unused",
		limit: 1,
		page: 2,
	});
	expect(readPreview(secondPage).arguments).toEqual({
		artworks: [
			{
				artworkId: readPageIds(secondPage.text)[0],
			},
		],
	});
	const emptyPage = await readCollection({
		page: 3,
		limit: 1,
	});
	expect(emptyPage.text).not.toMatch(/^Preview:/m);
	expect(emptyPage.structuredContent ?? {}).not.toHaveProperty("preview");
	const generalImage = await client.callTool({
		name: "artwork_preview",
		arguments: {
			artworkId: 6003,
		},
	});
	expect(generalImage.isError).toBe(true);
}, 30_000);
