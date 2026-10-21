import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const openBoardFn = async () => {
	const boardCommandFx = vi.fn(
		(_projectId: string, _commands: BoardCommandSchema.Type["commands"]) =>
			Effect.succeed({
				status: "success" as const,
				steps: [],
				text: "Admitted",
				screenshots: [],
			}),
	);
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		boardCommandFx,
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: studioTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	return {
		client,
		project,
		boardCommandFx,
	};
};

const screenshotsFn = (count: number) =>
	Array.from(
		{
			length: count,
		},
		(_, index) => ({
			id: `image-${index}`,
			type: "screenshot" as const,
		}),
	);

it("rejects invalid screenshot counts and Tick steps before native dispatch", async () => {
	const { client, project, boardCommandFx } = await openBoardFn();
	const reset = {
		id: "reset",
		type: "reset",
	};
	const runtime = {
		id: "read",
		type: "runtime",
	};
	const cases = [
		{
			commands: [
				runtime,
				...screenshotsFn(4),
				reset,
			],
			valid: true,
		},
		{
			commands: [
				runtime,
				...screenshotsFn(5),
				reset,
			],
			valid: false,
		},
		{
			commands: [
				{
					id: "tick",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
			],
			valid: true,
		},
		{
			commands: [
				{
					id: "tick",
					type: "tick",
					data: {
						elapsedMs: 150,
					},
				},
			],
			valid: false,
		},
	];
	let dispatched = 0;
	for (const scenario of cases) {
		const input = {
			commands: scenario.commands,
		};
		const result = await client.callTool({
			name: "board_command",
			arguments: input,
		});
		expect(result.isError === true, JSON.stringify(result.content)).toBe(!scenario.valid);
		if (scenario.valid) {
			dispatched += 1;
			expect(boardCommandFx).toHaveBeenLastCalledWith(project.projectId, scenario.commands);
		}
		expect(boardCommandFx).toHaveBeenCalledTimes(dispatched);
	}
});

it("rejects cross-type command-ID collisions before native dispatch", async () => {
	const { client, project, boardCommandFx } = await openBoardFn();
	for (const duplicate of [
		false,
		true,
	]) {
		const input = {
			commands: [
				{
					id: "reset",
					type: "reset",
				},
				{
					id: duplicate ? "reset" : "read",
					type: "runtime",
				},
			],
		};
		const result = await client.callTool({
			name: "board_command",
			arguments: input,
		});
		expect(result.isError === true).toBe(duplicate);
		if (!duplicate) {
			expect(boardCommandFx).toHaveBeenCalledExactlyOnceWith(
				project.projectId,
				input.commands,
			);
		}
		expect(boardCommandFx).toHaveBeenCalledTimes(1);
	}
});
