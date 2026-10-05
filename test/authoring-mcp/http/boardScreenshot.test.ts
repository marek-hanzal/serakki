import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, expect, it } from "vitest";

import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("pairs Board screenshots with command IDs and serves their PNG bytes only for the open project", async () => {
	const firstPng = await sharp({
		create: {
			width: 64,
			height: 32,
			channels: 4,
			background: {
				r: 210,
				g: 30,
				b: 120,
				alpha: 0.5,
			},
		},
	})
		.png()
		.toBuffer();
	const secondPng = await sharp({
		create: {
			width: 32,
			height: 64,
			channels: 4,
			background: {
				r: 40,
				g: 200,
				b: 100,
				alpha: 0.25,
			},
		},
	})
		.png()
		.toBuffer();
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
			config: editorTestConfig,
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
					id: "before",
					type: "screenshot",
				},
				{
					id: "after",
					type: "screenshot",
				},
			],
		},
	});
	expect(result.isError).not.toBe(true);
	expect(result.content.map((part) => part.type)).toEqual([
		"text",
		"text",
		"image",
		"text",
		"image",
	]);
	const images = result.content.filter((part) => part.type === "image");
	expect(images.map((part) => part.type === "image" && part.mimeType)).toEqual([
		"image/png",
		"image/png",
	]);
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
	expect(new URL(urls[0]!).pathname).toMatch(
		/^\/api\/board\/screenshots\/[A-Za-z0-9_-]{32}\.png$/u,
	);
	expect(urls[0]).not.toBe(urls[1]);
	for (const [index, url] of urls.entries()) {
		const response = await fetch(url);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/png");
		expect(response.headers.get("cache-control")).toContain("no-store");
		expect(Buffer.from(await response.arrayBuffer())).toEqual(
			index === 0 ? firstPng : secondPng,
		);
		const repeated = await fetch(url);
		expect(Buffer.from(await repeated.arrayBuffer())).toEqual(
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
				...editorTestConfig,
				meta: {
					...editorTestConfig.meta,
					id: "another-project",
				},
			},
			resources: [],
		}),
	);
	ownership.setProjectContextFn(otherProject.projectId);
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
			config: editorTestConfig,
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
	expect(result.structuredContent).toEqual({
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
				error: "The Board screenshot is not PNG data.",
			},
		],
	});
	expect(result.content[0]).toMatchObject({
		type: "text",
		text: expect.stringContaining('ID: "move-1"'),
	});
	expect(result.content[1]).toMatchObject({
		type: "text",
		text: expect.stringContaining('Screenshot for command ID "image-2" could not be published'),
	});
});
