import { Effect } from "effect";
import { z } from "zod";
import { afterEach, expect, it } from "vitest";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import { BoardCommandStepSchema } from "~/editor-board/schema/BoardCommandStepSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createManualBoardHarnessFx } from "./support/createManualBoardHarnessFx";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	registerMcpCleanup,
} from "./support/createMcpHarness";

const SettlementSchema = z.object({
	steps: z.array(BoardCommandStepSchema),
});
afterEach(cleanupMcpHarnesses);

it("removes only the exact live instance through MCP and preserves runtime on rejected cleanup", async () => {
	let board: Effect.Success<ReturnType<typeof createManualBoardHarnessFx>> | undefined;
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		(projectId, commands) =>
			board === undefined
				? Effect.fail(new Error("Board missing."))
				: board.runFx(projectId, commands),
	);
	board = Effect.runSync(createManualBoardHarnessFx(repository));
	registerMcpCleanup(() => Effect.runPromise(board!.closeFx));
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: editorTestPayload.resources,
			config: GameConfigSchema.parse({
				...editorTestPayload.config,
				items: {
					water: {
						...editorTestPayload.config.items.water,
						lines: [
							{
								uid: "wait",
								title: "Wait",
								runtimeMs: 1000,
								input: [],
								rules: [],
							},
						],
					},
				},
			}),
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const run = async (commands: BoardCommandSchema.Type["commands"]) => {
		const response = await client.callTool({
			name: "board_command",
			arguments: {
				commands,
			},
		});
		return {
			response,
			steps: SettlementSchema.parse(response.structuredContent).steps,
		};
	};
	const readRuntime = async () => {
		const { steps } = await run([
			{
				id: "read",
				type: "runtime",
			},
		]);
		const step = steps[0];
		if (step?.status !== "success" || step.type !== "runtime" || !("items" in step.result))
			throw new Error("Full runtime missing.");
		return step.result;
	};
	const { steps: spawnSteps } = await run([
		{
			id: "spawn",
			type: "spawn_item",
			data: {
				itemUid: "water",
				space: 0,
				x: 1,
				y: 1,
			},
		},
	]);
	const spawn = spawnSteps[0];
	if (spawn?.status !== "success" || spawn.type !== "spawn_item")
		throw new Error("Spawn missing.");
	const itemId = spawn.result.itemId;
	const { response: queued } = await run([
		{
			id: "queue",
			type: "enqueue_line",
			data: {
				ownerItemId: itemId,
				lineUid: "wait",
			},
		},
	]);
	expect(queued.isError).toBe(false);
	const before = await readRuntime();
	const rejected = await run([
		{
			id: "busy",
			type: "remove_item",
			data: {
				itemId,
			},
		},
		{
			id: "must-not-reset",
			type: "reset",
		},
	]);
	expect(rejected.response.isError).toBe(true);
	expect(rejected.steps[0]).toMatchObject({
		id: "busy",
		type: "remove_item",
		status: "failed",
	});
	expect(rejected.steps[1]).toMatchObject({
		id: "must-not-reset",
		status: "skipped",
	});
	expect(await readRuntime()).toEqual(before);
	const removed = await run([
		{
			id: "clear",
			type: "clear_queue",
			data: {
				ownerItemId: itemId,
			},
		},
		{
			id: "remove",
			type: "remove_item",
			data: {
				itemId,
			},
		},
	]);
	expect(removed.response.isError).toBe(false);
	expect(removed.steps[1]).toEqual({
		id: "remove",
		type: "remove_item",
		status: "success",
		result: {
			itemId,
			itemUid: "water",
			previousLocation: spawn.result.location,
		},
	});
	const after = await readRuntime();
	expect(after).toEqual({
		...before,
		items: before.items.filter((item) => item.id !== itemId),
		jobQueue: [],
	});
	const missing = await run([
		{
			id: "missing",
			type: "remove_item",
			data: {
				itemId,
			},
		},
		{
			id: "must-not-reset",
			type: "reset",
		},
	]);
	expect(missing.response.isError).toBe(true);
	expect(missing.steps[0]).toEqual({
		id: "missing",
		type: "remove_item",
		status: "failed",
		error: expect.stringContaining(itemId),
	});
	expect(missing.steps[1]).toMatchObject({
		status: "skipped",
	});
	expect(await readRuntime()).toEqual(after);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
