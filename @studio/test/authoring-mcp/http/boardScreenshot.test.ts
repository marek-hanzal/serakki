import { Effect } from "effect";
import { createTestImage } from "~test/image-processing/testImage";
import { afterEach, expect, it } from "vitest";

import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { cleanupMcpHarnesses, createMcpHarness } from "./support/createMcpHarness";
import { toolDocumentFn, toolJsonFn } from "./support/toolText";

afterEach(cleanupMcpHarnesses);

it("pairs Board screenshot image blocks with command IDs and returns their PNG bytes", async () => {
	const firstPng = await createTestImage({
		width: 64,
		height: 32,
		format: "png",
		color: [
			210,
			30,
			120,
			128,
		],
	});
	const secondPng = await createTestImage({
		width: 32,
		height: 64,
		format: "png",
		color: [
			40,
			200,
			100,
			64,
		],
	});
	const { client } = await createMcpHarness({
		boardCommandFx: (_projectId, commands) =>
			Effect.succeed({
				status: "success",
				steps: commands.map(({ id }) => ({
					id,
					type: "screenshot" as const,
					status: "success" as const,
					result: {
						mimeType: "image/png" as const,
					},
				})),
				text: '# Board command log\n\nID: "before"\n\nID: "after"',
				screenshots: commands.flatMap((command) =>
					command.type === "screenshot"
						? [
								{
									id: command.id,
									dataUrl: `data:image/png;base64,${(command.id === "before" ? firstPng : secondPng).toString("base64")}`,
								},
							]
						: [],
				),
			}),
		project: {
			config: studioTestConfig,
			resources: [],
		},
	});
	const commands = [
		{
			id: "before",
			type: "screenshot",
		},
		{
			id: "after",
			type: "screenshot",
		},
	];
	const result = await client.callTool({
		name: "board_command",
		arguments: {
			commands,
		},
	});
	expect(toolJsonFn(result)).toMatchObject({
		status: "success",
		images: [
			"before",
			"after",
		],
	});
	const images = result.content.filter((part) => part.type === "image");
	expect(images.map((part) => part.type === "image" && Buffer.from(part.data, "base64"))).toEqual(
		[
			firstPng,
			secondPng,
		],
	);
});

it("keeps committed step results when publishing a captured image fails", async () => {
	const { client } = await createMcpHarness({
		boardCommandFx: (_projectId, commands) =>
			Effect.succeed({
				status: "success",
				steps: commands.map(({ id }) => ({
					id,
					type: "screenshot" as const,
					status: "success" as const,
					result: {
						mimeType: "image/png" as const,
					},
				})),
				text: '# Board command log\n\nID: "move-1"\n\nStatus: success',
				screenshots: [
					{
						id: "image-2",
						dataUrl: "not a PNG",
					},
				],
			}),
		project: {
			config: studioTestConfig,
			resources: [],
		},
	});
	const result = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "image-2",
					type: "screenshot",
				},
			],
		},
	});
	expect(result.isError).toBe(true);
	expect(toolDocumentFn(result)).toEqual({
		status: "failed",
		executionStatus: "success",
		steps: [
			{
				id: "image-2",
				type: "screenshot",
				status: "success",
				result: {
					mimeType: "image/png",
				},
			},
		],
		screenshotPublicationErrors: [
			{
				id: "image-2",
				error: expect.any(String),
			},
		],
	});
});
