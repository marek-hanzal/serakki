import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, expect, it } from "vitest";

import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns bounded Artwork bytes to MCP and the same PNG through a scoped browser URL", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: editorTestConfig,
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
	const sourceBytes = await sharp({
		create: {
			width: 1200,
			height: 1200,
			channels: 4,
			background: {
				r: 120,
				g: 40,
				b: 80,
				alpha: 0.5,
			},
		},
	})
		.avif({
			lossless: true,
			chromaSubsampling: "4:4:4",
		})
		.toBuffer();
	await writeFile(source, sourceBytes);
	await Effect.runPromise(
		repository.upsertResourceFilesFx({
			projectId: project.projectId,
			resources: [
				{
					uid: "large-artwork",
					type: "artwork",
					title: "Large Artwork",
					path: source,
					size: sourceBytes.byteLength,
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
			artworkId: "large-artwork",
		},
	});
	expect(result.isError).not.toBe(true);
	const image = result.content.find((entry) => entry.type === "image");
	const text = result.content.find((entry) => entry.type === "text");
	if (image?.type !== "image" || text?.type !== "text")
		throw new Error("Expected both MCP image bytes and a preview URL.");
	expect(image.mimeType).toBe("image/png");
	const bytes = Buffer.from(image.data, "base64");
	expect(await sharp(bytes).metadata()).toMatchObject({
		format: "png",
		width: 512,
		height: 512,
		channels: 4,
	});
	const url = text.text.match(/Download: (https?:\/\/\S+)/u)?.[1];
	if (url === undefined) throw new Error("Expected a browser-download URL.");
	expect(new URL(url).pathname).toBe("/api/artworks/large-artwork/preview");
	expect(new URL(url).search).toBe("");
	const downloaded = await fetch(url);
	expect(downloaded.status).toBe(200);
	expect(downloaded.headers.get("content-type")).toBe("image/png");
	expect(downloaded.headers.get("cache-control")).toContain("no-store");
	expect(Buffer.from(await downloaded.arrayBuffer())).toEqual(bytes);
	const atlasResult = await client.callTool({
		name: "artwork_atlas",
		arguments: {
			artworks: [
				{
					artworkId: "large-artwork",
					showArtworkId: true,
				},
				{
					artworkId: "large-artwork",
				},
			],
		},
	});
	expect(atlasResult.isError).not.toBe(true);
	const atlasImage = atlasResult.content.find((entry) => entry.type === "image");
	const atlasText = atlasResult.content.find((entry) => entry.type === "text");
	if (atlasImage?.type !== "image" || atlasText?.type !== "text")
		throw new Error("Expected MCP atlas bytes and a download URL.");
	const atlasBytes = Buffer.from(atlasImage.data, "base64");
	expect(await sharp(atlasBytes).metadata()).toMatchObject({
		format: "png",
		width: 520,
		height: 256,
		channels: 4,
	});
	const atlasPixels = await sharp(atlasBytes).ensureAlpha().raw().toBuffer();
	const alphaAt = (x: number, y: number) => atlasPixels[(y * 520 + x) * 4 + 3]!;
	expect(alphaAt(260, 120)).toBe(0); // Transparent gap between the cells.
	expect(alphaAt(1, 120)).toBeGreaterThan(0); // Visible cell outline.
	expect(alphaAt(20, 244)).toBeGreaterThan(alphaAt(284, 244)); // Only the first ID is burned in.
	expect(atlasText.text).toContain("1. large-artwork (ID shown)");
	expect(atlasText.text).toContain("2. large-artwork\n");
	const atlasUrl = atlasText.text.match(/Download: (https?:\/\/\S+)/u)?.[1];
	if (atlasUrl === undefined) throw new Error("Expected an atlas download URL.");
	expect(new URL(atlasUrl).pathname).toBe("/api/artworks/atlas");
	const atlasDownload = await fetch(atlasUrl);
	expect(atlasDownload.status).toBe(200);
	expect(atlasDownload.headers.get("content-type")).toBe("image/png");
	expect(Buffer.from(await atlasDownload.arrayBuffer())).toEqual(atlasBytes);
	expect((await fetch(new URL("/api/artworks/atlas", atlasUrl))).status).toBe(400);
	expect(
		(await fetch(new URL(`/projects/${project.projectId}/artworks/large-artwork/preview`, url)))
			.status,
	).toBe(404);
	expect(
		(await fetch(new URL(`/projects/${project.projectId}/artworks/atlas`, atlasUrl))).status,
	).toBe(404);
	const invalidAtlas = await client.callTool({
		name: "artwork_atlas",
		arguments: {
			artworks: Array.from(
				{
					length: 10,
				},
				() => ({
					artworkId: "large-artwork",
				}),
			),
		},
	});
	expect(invalidAtlas.isError).toBe(true);
	const wrongArtwork = new URL(url);
	wrongArtwork.pathname = wrongArtwork.pathname.replace("large-artwork", "other-artwork");
	expect((await fetch(wrongArtwork)).status).toBe(404);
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
				...editorTestConfig,
				meta: {
					...editorTestConfig.meta,
					id: "other-project",
				},
			},
			resources: [],
		}),
	);
	const otherSource = join(directory, "other.avif");
	const otherBytes = await sharp({
		create: {
			width: 64,
			height: 64,
			channels: 4,
			background: {
				r: 20,
				g: 180,
				b: 40,
				alpha: 1,
			},
		},
	})
		.avif({
			lossless: true,
			chromaSubsampling: "4:4:4",
		})
		.toBuffer();
	await writeFile(otherSource, otherBytes);
	await Effect.runPromise(
		repository.upsertResourceFilesFx({
			projectId: otherProject.projectId,
			resources: [
				{
					uid: "large-artwork",
					type: "artwork",
					title: "Other Artwork",
					path: otherSource,
					size: otherBytes.byteLength,
				},
			],
		}),
	);
	ownership.setProjectContextFn(otherProject.projectId);
	const switchedPreview = await fetch(url);
	expect(switchedPreview.status).toBe(200);
	expect(Buffer.from(await switchedPreview.arrayBuffer())).not.toEqual(bytes);
	const switchedAtlas = await fetch(atlasUrl);
	expect(switchedAtlas.status).toBe(200);
	expect(Buffer.from(await switchedAtlas.arrayBuffer())).not.toEqual(atlasBytes);
	ownership.clearProjectContextFn(otherProject.projectId);
	expect((await fetch(url)).status).toBe(404);
	expect((await fetch(atlasUrl)).status).toBe(404);
}, 30_000);
