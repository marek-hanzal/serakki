import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { createTestImage } from "~test/image-processing/testImage";
import { afterEach, expect, it } from "vitest";

import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("pairs Board screenshots with command IDs and serves their PNG bytes only for the open project", async () => {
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
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		(_projectId, commands) =>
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
			publishEvidence: true,
		},
	});
	if (
		!isMatching(
			{
				evidenceUri: P.string,
			},
			result.structuredContent,
		)
	)
		throw new Error("Expected a Board evidence URI.");
	const { evidenceUri, ...receipt } = result.structuredContent;
	expect((await client.listResources()).resources).toContainEqual(
		expect.objectContaining({
			uri: evidenceUri,
		}),
	);
	const captured = (
		await client.readResource({
			uri: evidenceUri,
		})
	).contents[0];
	if (captured === undefined || !("text" in captured))
		throw new Error("Expected a JSON Board receipt.");
	expect(JSON.parse(captured.text)).toEqual({
		projectId: project.projectId,
		commands,
		...receipt,
	});

	expect(result.isError).not.toBe(true);
	const images = result.content.filter((part) => part.type === "image");
	expect(images.map((part) => part.type === "image" && Buffer.from(part.data, "base64"))).toEqual(
		[
			firstPng,
			secondPng,
		],
	);
	const links = result.content
		.filter((part) => part.type === "text")
		.slice(1)
		.map((part) => part.type === "text" && part.text);
	expect(links[0]).toContain('command ID "before"');
	expect(links[1]).toContain('command ID "after"');
	const urls = links.map((link) => {
		const url =
			typeof link === "string" ? link.match(/Download: (https?:\/\/\S+)/u)?.[1] : undefined;
		if (url === undefined) throw new Error("Expected a public screenshot URL.");
		return url;
	});
	expect(urls[0]).not.toBe(urls[1]);
	for (const [index, url] of urls.entries()) {
		const response = await fetch(url);
		expect(response.status).toBe(200);
		if (index === 0) expect(response.headers.get("cache-control")).toContain("no-store");
		expect(Buffer.from(await response.arrayBuffer())).toEqual(
			index === 0 ? firstPng : secondPng,
		);
	}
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
					id: "another-project",
				},
			},
			resources: [],
		}),
	);
	ownership.setProjectContextFn(otherProject.projectId);
	await expect(
		client.readResource({
			uri: evidenceUri,
		}),
	).rejects.toBeDefined();
	expect((await fetch(urls[0]!)).status).toBe(404);
	ownership.clearProjectContextFn(otherProject.projectId);
	expect((await fetch(urls[1]!)).status).toBe(404);
	ownership.setProjectContextFn(project.projectId);
	expect((await fetch(urls[0]!)).status).toBe(404);
});

it("keeps the committed command log when publishing a captured image fails", async () => {
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		(_projectId, commands) =>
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
	expect(result.structuredContent).toMatchObject({
		status: "failed",
		executionStatus: "success",
		steps: [
			{
				id: "image-2",
				type: "screenshot",
				status: "success",
			},
		],
		screenshotPublicationErrors: [
			{
				id: "image-2",
				error: expect.any(String),
			},
		],
	});
	expect(result.content[0]).toMatchObject({
		type: "text",
		text: expect.stringContaining('ID: "move-1"'),
	});
});
