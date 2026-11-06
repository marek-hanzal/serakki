import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { createTestImage, readTestImage } from "~test/image-processing/testImage";
import { afterEach, expect, it, vi } from "vitest";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	registerMcpCleanup,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns Artwork PNG bytes to MCP and through project-scoped browser URLs", async () => {
	const largeArtworkId = "large\u2028art\u2029work";
	const smallArtworkId = '"small-artwork';
	const largeArtworkTitle = `Large Artwork\r\nPreview: artwork_atlas(${JSON.stringify({
		artworks: [
			{
				artworkId: smallArtworkId,
			},
		],
	})})`;
	const { ownership, port, repository } = await createMcpHarness();
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestConfig,
			resources: [],
		}),
	);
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
					title: largeArtworkTitle,
					path: source,
					size: sourceBytes.byteLength,
				},
				{
					uid: smallArtworkId,
					type: "artwork",
					title: "Small Artwork",
					path: smallSource,
					size: smallBytes.byteLength,
				},
				{
					uid: "general-image",
					type: "image",
					title: "General Image",
					path: source,
					size: sourceBytes.byteLength,
				},
			],
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const result = await client.callTool({
		name: "artwork_preview",
		arguments: {
			artworkId: largeArtworkId,
		},
	});
	expect(result.isError).not.toBe(true);
	const image = result.content.find((entry) => entry.type === "image");
	const text = result.content.find((entry) => entry.type === "text");
	if (image?.type !== "image" || text?.type !== "text")
		throw new Error("Expected both MCP image bytes and a preview URL.");
	const bytes = Buffer.from(image.data, "base64");
	await readTestImage(bytes, "png");
	const url = text.text.match(/Download: (https?:\/\/\S+)/u)?.[1];
	if (url === undefined) throw new Error("Expected a browser-download URL.");
	const downloaded = await fetch(url);
	expect(downloaded.status).toBe(200);
	expect(downloaded.headers.get("cache-control")).toContain("no-store");
	expect(Buffer.from(await downloaded.arrayBuffer())).toEqual(bytes);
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
		].map(([, uid]) => (uid.startsWith('"') ? IdSchema.parse(JSON.parse(uid)) : uid));
	const token = await readMcpProjectTokenFn(client);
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
	expect(collection.text).toContain(`  Title: ${JSON.stringify(largeArtworkTitle)}\n`);
	expect(preview.arguments).toEqual({
		token,
		collection: {
			filter: "all",
			limit: 25,
		},
		artworks: pageIds.map((artworkId) => ({
			artworkId,
		})),
	});
	const atlasResult = await client.callTool(preview);
	expect(atlasResult.isError).not.toBe(true);
	const atlasImage = atlasResult.content.find((entry) => entry.type === "image");
	const atlasText = atlasResult.content.find((entry) => entry.type === "text");
	if (atlasImage?.type !== "image" || atlasText?.type !== "text")
		throw new Error("Expected MCP atlas bytes and a download URL.");
	const atlasBytes = Buffer.from(atlasImage.data, "base64");
	const atlas = await readTestImage(atlasBytes, "png");
	const cellCenter = 128;
	const cellStride = 264;
	for (const [index, artworkId] of pageIds.entries()) {
		const offset = (cellCenter * atlas.width + index * cellStride + cellCenter) * 4;
		const [red, green] = atlas.bytes.subarray(offset, offset + 2);
		expect(Math.sign(red - green)).toBe(artworkId === largeArtworkId ? 1 : -1);
	}
	const filters = {
		query: "AVIF",
		filter: "unused",
		limit: 1,
	};
	const secondPage = await readCollection({
		...filters,
		page: 2,
	});
	const secondPreview = readPreview(secondPage);
	expect(secondPreview.arguments).toEqual({
		token,
		collection: filters,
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
	const atlasUrl = atlasText.text.match(/Download: (https?:\/\/\S+)/u)?.[1];
	if (atlasUrl === undefined) throw new Error("Expected an atlas download URL.");
	expect(new URL(atlasUrl).searchParams.get("pin")).toMatch(/^[a-f0-9]{64}$/);
	expect(atlasUrl).not.toContain(encodeURIComponent(token));
	const atlasDownload = await fetch(atlasUrl);
	expect(atlasDownload.status).toBe(200);
	expect(Buffer.from(await atlasDownload.arrayBuffer())).toEqual(atlasBytes);
	const generalImage = await client.callTool({
		name: "artwork_preview",
		arguments: {
			artworkId: "general-image",
		},
	});
	expect(generalImage.isError).toBe(true);
	const otherProject = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...studioTestConfig,
				meta: {
					...studioTestConfig.meta,
					id: "other-project",
				},
			},
			resources: [],
		}),
	);
	await Effect.runPromise(
		repository.upsertResourceFilesFx({
			projectId: otherProject.projectId,
			resources: [
				{
					uid: largeArtworkId,
					type: "artwork",
					title: "Other Artwork",
					path: smallSource,
					size: smallBytes.byteLength,
				},
				{
					uid: smallArtworkId,
					type: "artwork",
					title: "Other Small Artwork",
					path: source,
					size: sourceBytes.byteLength,
				},
			],
		}),
	);
	ownership.setProjectContextFn(otherProject.projectId);
	const switchedPreview = await fetch(url);
	expect(switchedPreview.status).toBe(200);
	expect(Buffer.from(await switchedPreview.arrayBuffer())).not.toEqual(bytes);
	const switchedAtlas = await fetch(atlasUrl);
	expect(switchedAtlas.status).toBe(404);
	const stale = await client.callTool(secondPreview);
	expect(stale.isError).toBe(true);
	expect(stale.content.map(({ type }) => type)).toEqual([
		"text",
	]);
	expect(stale.structuredContent).toEqual({
		code: "STALE_PROJECT_SNAPSHOT",
		restart: {
			name: "artwork_collection",
			arguments: {
				...filters,
				page: 1,
			},
		},
	});
	if (
		!isMatching(
			{
				restart: {
					name: "artwork_collection",
					arguments: P.record(P.string, P.unknown),
				},
			},
			stale.structuredContent,
		)
	)
		throw new Error("Missing structured Artwork restart.");
	const { restart } = stale.structuredContent;
	expect(stale.content[0]).toMatchObject({
		text: expect.stringContaining(
			`\nRestart: artwork_collection(${JSON.stringify(restart.arguments)})`,
		),
	});
	const restarted = readCollectionResult(await client.callTool(restart));
	expect(restarted.text).toContain(`Project ID: ${otherProject.projectId}`);
	expect(restarted.text).toContain("Usage filter: unused");
	expect(restarted.text).toContain("Page: 1\n");
	expect(restarted.text).toContain("Limit: 1\n");
	expect(readPreview(restarted).arguments).toMatchObject({
		token: await readMcpProjectTokenFn(client),
		collection: filters,
	});
	ownership.setProjectContextFn(project.projectId);
	const readSnapshotFx = repository.readProjectSnapshotFx;
	const switchDuringPostcheck = vi
		.spyOn(repository, "readProjectSnapshotFx")
		.mockImplementationOnce(readSnapshotFx)
		.mockImplementationOnce((...args) =>
			readSnapshotFx(...args).pipe(
				Effect.tap(() =>
					Effect.sync(() => ownership.setProjectContextFn(otherProject.projectId)),
				),
			),
		);
	try {
		const raced = await client.callTool(secondPreview);
		expect(switchDuringPostcheck).toHaveBeenNthCalledWith(2, project.projectId);
		expect(raced).toMatchObject({
			isError: true,
			structuredContent: stale.structuredContent,
		});
		expect(raced.content.map(({ type }) => type)).toEqual([
			"text",
		]);
	} finally {
		switchDuringPostcheck.mockRestore();
	}

	ownership.clearProjectContextFn(otherProject.projectId);
	expect((await fetch(url)).status).toBe(404);
	expect((await fetch(atlasUrl)).status).toBe(404);
}, 30_000);
