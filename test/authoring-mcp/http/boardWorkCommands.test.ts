import { z } from "zod";
import { BoardCommandStepSchema } from "~/editor-board/schema/BoardCommandStepSchema";
const SettlementSchema = z.object({
	steps: z.array(BoardCommandStepSchema),
});
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";

import { createManualBoardHarnessFx } from "./support/createManualBoardHarnessFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("forwards exact input, queued request and active Job identities through player operations", async () => {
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
				templates: (editorTestPayload.config.templates ?? []).map((template) => ({
					...template,
					board: [
						...template.board,
						{
							itemUid: "stone",
							x: 1,
							y: 0,
						},
					],
				})),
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
										mode: "reserve",
									},
								],
								rules: [],
							},
							{
								uid: "line:water:free",
								title: "Work without materials",
								runtimeMs: 1_000,
								input: [],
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
	const textFn = (result: Awaited<ReturnType<typeof client.callTool>>) =>
		result.content.find((part) => part.type === "text")?.text ?? "";
	const boardText = textFn(
		await client.callTool({
			name: "board_snapshot",
			arguments: {},
		}),
	);
	const ownerItemId = boardText.match(/item template:water; live instance:([^\]]+)\]/)?.[1];
	if (ownerItemId === undefined) throw new Error("Missing live owner identity.");
	const fillResponse = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "fill-slot",
					type: "autofill_input",
					data: {
						ownerItemId,
						lineUid: "line:water:stone",
						inputIndex: 0,
					},
				},
			],
		},
	});
	expect(SettlementSchema.parse(fillResponse.structuredContent).steps[0]).toMatchObject({
		type: "autofill_input",
		status: "success",
		result: {
			ownerItemId,
			lineUid: "line:water:stone",
			inputIndex: 0,
			scheduledItemCount: 1,
		},
	});
	const withdrawnResponse = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "deliver",
					type: "tick",
					data: {
						elapsedMs: 300,
					},
				},
				{
					id: "withdraw",
					type: "withdraw_input",
					data: {
						ownerItemId,
						lineUid: "line:water:stone",
						inputIndex: 0,
					},
				},
			],
		},
	});
	expect(SettlementSchema.parse(withdrawnResponse.structuredContent).steps[1]).toMatchObject({
		type: "withdraw_input",
		status: "success",
		result: {
			ownerItemId,
			lineUid: "line:water:stone",
			inputIndex: 0,
			withdrawnItemCount: 1,
		},
	});
	const queuedResponse = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "queue",
					type: "enqueue_line",
					data: {
						ownerItemId,
						lineUid: "line:water:free",
					},
				},
			],
		},
	});
	const queued = SettlementSchema.parse(queuedResponse.structuredContent).steps[0];
	if (queued?.status !== "success" || queued.type !== "enqueue_line")
		throw new Error("Queue result missing.");
	const requestId = queued.result.requestId;
	const clearedResponse = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "clear-exact",
					type: "clear_queue",
					data: {
						ownerItemId,
						requestId,
					},
				},
			],
		},
	});
	expect(SettlementSchema.parse(clearedResponse.structuredContent).steps[0]).toMatchObject({
		type: "clear_queue",
		status: "success",
		result: {
			ownerItemId,
			clearedRequestIds: [
				requestId,
			],
		},
	});
	const runningResponse = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "enqueue-free",
					type: "enqueue_line",
					data: {
						ownerItemId,
						lineUid: "line:water:free",
					},
				},
				{
					id: "start",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
				{
					id: "running",
					type: "runtime",
				},
			],
		},
	});
	const active = SettlementSchema.parse(runningResponse.structuredContent).steps[2];
	if (active?.status !== "success" || active.type !== "runtime" || !("jobs" in active.result))
		throw new Error("Active Job snapshot missing.");
	const jobId = active.result.jobs[0]?.id;
	if (jobId === undefined) throw new Error("Missing active Job identity.");
	const cancelledResponse = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "cancel-exact",
					type: "cancel_job",
					data: {
						ownerItemId,
						jobId,
					},
				},
			],
		},
	});
	expect(SettlementSchema.parse(cancelledResponse.structuredContent).steps[0]).toMatchObject({
		type: "cancel_job",
		status: "success",
		result: {
			ownerItemId,
			jobId,
			cancelled: true,
		},
	});
});
