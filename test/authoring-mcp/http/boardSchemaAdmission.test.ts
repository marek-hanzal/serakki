import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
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
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const { tools } = await client.listTools();
	const tool = tools.find((entry) => entry.name === "board_command");
	if (tool === undefined) throw new Error("Missing Board command tool.");
	return {
		client,
		project,
		boardCommandFx,
		schema: tool.inputSchema,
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

it("publishes Board screenshot and whole-step Tick admission through real tools/list before dispatch", async () => {
	const { client, project, boardCommandFx, schema } = await openBoardFn();
	const validate = new Ajv2020({
		strict: false,
	}).compile(schema);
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
				reset,
				runtime,
			],
			valid: true,
		},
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
		expect(BoardCommandSchema.safeParse(input).success).toBe(scenario.valid);
		expect(validate(input), JSON.stringify(validate.errors)).toBe(scenario.valid);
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

it("declares command-ID uniqueness as canonical admission and rejects cross-type collisions before dispatch", async () => {
	const { client, project, boardCommandFx, schema } = await openBoardFn();
	expect(schema["x-serakki-canonical-validation"]).toEqual([
		"unique-command-ids",
	]);
	const validate = new Ajv2020({
		strict: false,
	}).compile(schema);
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
		// Whole-object uniqueness cannot reject equal IDs on different command variants.
		expect(validate(input), JSON.stringify(validate.errors)).toBe(true);
		const parsed = BoardCommandSchema.safeParse(input);
		expect(parsed.success).toBe(!duplicate);
		const result = await client.callTool({
			name: "board_command",
			arguments: input,
		});
		expect(result.isError === true).toBe(duplicate);
		if (duplicate) {
			expect(parsed.error?.issues).toContainEqual(
				expect.objectContaining({
					path: [
						"commands",
						1,
						"id",
					],
					message: "Command IDs must be unique within one batch.",
				}),
			);
		} else {
			expect(boardCommandFx).toHaveBeenCalledExactlyOnceWith(
				project.projectId,
				input.commands,
			);
		}
		expect(boardCommandFx).toHaveBeenCalledTimes(1);
	}
});
