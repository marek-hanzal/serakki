import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { createTestImage, readTestImage } from "~test/image-processing/testImage";
import { afterEach, expect, it } from "vitest";

import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns Artwork PNG bytes to MCP and through project-scoped browser URLs", async () => {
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
	const bytes = Buffer.from(image.data, "base64");
	await readTestImage(bytes, "png");
	const url = text.text.match(/Download: (https?:\/\/\S+)/u)?.[1];
	if (url === undefined) throw new Error("Expected a browser-download URL.");
	const downloaded = await fetch(url);
	expect(downloaded.status).toBe(200);
	expect(downloaded.headers.get("cache-control")).toContain("no-store");
	expect(Buffer.from(await downloaded.arrayBuffer())).toEqual(bytes);
	const atlasResult = await client.callTool({
		name: "artwork_atlas",
		arguments: {
			artworks: [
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
	await readTestImage(atlasBytes, "png");
	const atlasUrl = atlasText.text.match(/Download: (https?:\/\/\S+)/u)?.[1];
	if (atlasUrl === undefined) throw new Error("Expected an atlas download URL.");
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
	const otherSource = join(directory, "other.avif");
	const otherBytes = await createTestImage({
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
