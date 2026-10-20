import { z } from "zod";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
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

const BoardSettlementSchema = z.object({
	steps: z.array(BoardCommandStepSchema),
});
afterEach(cleanupMcpHarnesses);

it("exposes the same ordered manual Board batch through the MCP HTTP handler", async () => {
	let board: Effect.Success<ReturnType<typeof createManualBoardHarnessFx>> | undefined;
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		(projectId, commands) =>
			board === undefined
				? Effect.fail(new Error("Board did not start."))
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
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const response = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "committed",
					type: "spawn_item",
					data: {
						itemUid: "water",
						space: 0,
						x: 1,
						y: 1,
					},
				},
				{
					id: "rejected",
					type: "spawn_item",
					data: {
						itemUid: "water",
						space: 0,
						x: 1,
						y: 1,
					},
				},
				{
					id: "must-not-run",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
			],
		},
	});
	expect(response.isError).toBe(true);
	expect(response.structuredContent).toEqual({
		status: "failed",
		executionStatus: "failed",
		steps: [
			{
				id: "committed",
				type: "spawn_item",
				status: "success",
				result: {
					itemId: expect.any(String),
					itemUid: "water",
					location: {
						scope: "board",
						space: 0,
						position: {
							x: 1,
							y: 1,
						},
					},
				},
			},
			{
				id: "rejected",
				type: "spawn_item",
				status: "failed",
				error: expect.stringContaining("is occupied"),
			},
			{
				id: "must-not-run",
				type: "tick",
				status: "skipped",
				error: expect.any(String),
			},
		],
		screenshotPublicationErrors: [],
	});
});

it("returns the accepted enqueue identity before Tick dispatches any Job", async () => {
	let board: Effect.Success<ReturnType<typeof createManualBoardHarnessFx>> | undefined;
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		(projectId, commands) =>
			board === undefined
				? Effect.fail(new Error("Board did not start."))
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
			config: GameConfigSchema.parse({
				...editorTestPayload.config,
				items: {
					...editorTestPayload.config.items,
					water: {
						...editorTestPayload.config.items.water,
						ui: "default",
						lines: [
							{
								uid: "line:water:stone",
								title: "Work with stone",
								default: true,
								runtimeMs: 1_000,
								input: [
									{
										type: "materials",
										query: {
											distance: "close",
											selector: {
												type: "item",
												itemUid: "stone",
											},
										},
										quantity: {
											min: 1,
											max: 1,
										},
										mode: "consume",
									},
								],
								rules: [],
							},
						],
					},
					stone: {
						...editorTestPayload.config.items.water,
						uid: "stone",
						title: "Stone",
					},
				},
			}),
			resources: editorTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const initial = await client.callTool({
		name: "board_snapshot",
		arguments: {},
	});
	const ownerItemId = initial.content
		.find((part) => part.type === "text")
		?.text?.match(/live instance:([^\]]+)\]/)?.[1];
	expect(ownerItemId).toBeDefined();
	const waiting = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "click-default",
					type: "enqueue_line",
					data: {
						ownerItemId,
					},
				},
				{
					id: "before-tick",
					type: "runtime",
					data: {
						itemId: ownerItemId,
					},
				},
			],
		},
	});
	expect(waiting.isError).toBe(false);
	const waitingSteps = BoardSettlementSchema.parse(waiting.structuredContent).steps;
	const queuedRequest = waitingSteps[0];
	if (queuedRequest?.status !== "success" || queuedRequest.type !== "enqueue_line")
		throw new Error("Queue result missing.");
	expect(queuedRequest.result).toMatchObject({
		ownerItemId,
		lineUid: "line:water:stone",
	});
	expect(waitingSteps[1]).toMatchObject({
		result: {
			jobs: [],
			queuedJobs: [
				{
					id: queuedRequest.result.requestId,
				},
			],
		},
	});
});
