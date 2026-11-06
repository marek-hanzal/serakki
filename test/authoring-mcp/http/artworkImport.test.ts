import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it, vi } from "vitest";

import type { createMcpDiagnosticHandlerFx } from "~/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { createTestImage } from "~test/image-processing/testImage";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
	createMcpHarness,
} from "./support/createMcpHarness";

const { requestMock } = vi.hoisted(() => ({
	requestMock: vi.fn(),
}));
vi.mock("node:https", async (importOriginal) => ({
	...(await importOriginal<typeof import("node:https")>()),
	request: requestMock,
}));

afterEach(async () => {
	requestMock.mockReset();
	await cleanupMcpHarnesses();
});

it("uses the Artwork import receipt to preview and rename the committed resource", async () => {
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
	const bytes = await createTestImage({
		width: 8,
		height: 8,
		format: "png",
	});
	requestMock.mockImplementation((_url, _options, receive) =>
		Object.assign(new EventEmitter(), {
			end: () =>
				receive(
					Object.assign(
						Readable.from([
							bytes,
						]),
						{
							statusCode: 200,
						},
					),
				),
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const token = await readMcpProjectTokenFn(client);
	const imported = await client.callTool({
		name: "artwork_import",
		arguments: {
			file: {
				download_url: "https://20.209.105.193/artwork.png",
				file_id: "file-artwork",
				file_name: "artwork.png",
			},
			token,
		},
	});
	const receipt = imported.structuredContent;
	if (
		!isMatching(
			{
				artworkId: P.string,
			},
			receipt,
		)
	)
		throw new Error("Missing Artwork ID in import receipt.");
	const { artworkId } = receipt;
	const importToken = readMcpReceiptTokenFn(imported);
	expect(importToken).not.toBe(token);
	const preview = await client.callTool({
		name: "artwork_preview",
		arguments: {
			artworkId,
		},
	});
	expect(preview.isError).not.toBe(true);
	expect(preview.content).toContainEqual(
		expect.objectContaining({
			type: "image",
			mimeType: "image/png",
		}),
	);
	const title = "Renamed Artwork";
	const renamed = await client.callTool({
		name: "rename_artwork",
		arguments: {
			artworkId,
			title,
			token: importToken,
		},
	});
	expect(readMcpReceiptTokenFn(renamed)).not.toBe(importToken);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.resources).toContainEqual(
		expect.objectContaining({
			uid: artworkId,
			type: "artwork",
			title,
		}),
	);
});

it("rejects a private ChatGPT download URL through artwork_import without creating a resource", async () => {
	const records: createMcpDiagnosticHandlerFx.Record[] = [];
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		(record) =>
			Effect.sync(() => {
				records.push(record);
			}),
	);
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
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const result = await client.callTool({
		name: "artwork_import",
		arguments: {
			file: {
				download_url: "https://127.0.0.1/private.png?token=PRIVATE_TOKEN",
				file_id: "file-private",
			},
			token: await readMcpProjectTokenFn(client),
		},
	});
	expect(result.isError).toBe(true);
	await expect
		.poll(() =>
			records.some((record) => record.message === "Studio MCP artwork download rejected"),
		)
		.toBe(true);
	await expect
		.poll(() => records.some((record) => record.message === "Studio MCP tool completed"))
		.toBe(true);
	const completed = records.find((record) => record.message === "Studio MCP tool completed")!;
	expect(completed.body).not.toContain("127.0.0.1");
	expect(JSON.stringify(records)).not.toContain("private.png");
	expect(JSON.stringify(records)).not.toContain("PRIVATE_TOKEN");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
