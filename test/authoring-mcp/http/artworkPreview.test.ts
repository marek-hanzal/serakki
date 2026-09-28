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
	const source = join(directory, "large.png");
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
		.png()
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
	expect(new URL(url).pathname).toBe(
		`/projects/${project.projectId}/artworks/large-artwork/preview`,
	);
	expect(new URL(url).search).toBe("");
	const downloaded = await fetch(url);
	expect(downloaded.status).toBe(200);
	expect(downloaded.headers.get("content-type")).toBe("image/png");
	expect(downloaded.headers.get("cache-control")).toContain("no-store");
	expect(Buffer.from(await downloaded.arrayBuffer())).toEqual(bytes);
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
	ownership.clearProjectContextFn(project.projectId);
	expect((await fetch(url)).status).toBe(404);
});
