import { z } from "zod";
import { BoardCommandStepSchema } from "~/editor-board/schema/BoardCommandStepSchema";
import { BoardLineStatusSchema } from "~/editor-board/schema/BoardLineStatusSchema";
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

it("controls one owner's inputs, pending requests and exact active Job through player operations", async () => {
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
	expect(ownerItemId).toBeDefined();
	const initialStatusResponse = await client.callTool({
		name: "line_status",
		arguments: {
			ownerItemId,
		},
	});
	const initialStatus = BoardLineStatusSchema.parse(initialStatusResponse.structuredContent);
	expect(initialStatus.defaultLineUid).toBe("line:water:stone");
	expect(initialStatus.lines.find((line) => line.lineUid === "line:water:stone")).toMatchObject({
		autofill: {
			complete: true,
			selectedItemCount: 1,
		},
		inputs: [
			{
				inputIndex: 0,
				type: "materials",
				ready: false,
				missingQuantity: 1,
			},
		],
	});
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
				{
					id: "in-transit",
					type: "runtime",
				},
			],
		},
	});
	const fill = textFn(fillResponse);
	const fillSteps = SettlementSchema.parse(fillResponse.structuredContent).steps;
	expect(fill).toContain("Autofill scheduled 1 item(s) for input 0");
	const delivery = fillSteps[1];
	if (
		delivery?.status !== "success" ||
		delivery.type !== "runtime" ||
		!("items" in delivery.result)
	)
		throw new Error("Delivery snapshot missing.");
	expect(fillSteps[0]).toMatchObject({
		result: {
			scheduledItemCount: 1,
		},
	});
	expect(delivery.result.items.some((item) => item.location.scope === "delivery")).toBe(true);
	expect(delivery.result.jobQueue).toEqual([]);
	const settled = textFn(
		await client.callTool({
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
						id: "status-after-delivery",
						type: "line_status",
						data: {
							ownerItemId,
						},
					},
				],
			},
		}),
	);
	expect(settled).toContain("inputs ready for a new start: true");
	const withdrawnResponse = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "queued",
					type: "enqueue_line",
					data: {
						ownerItemId,
						lineUid: "line:water:stone",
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
				{
					id: "after-withdraw",
					type: "runtime",
				},
			],
		},
	});
	const withdrawn = textFn(withdrawnResponse);
	const withdrawnSteps = SettlementSchema.parse(withdrawnResponse.structuredContent).steps;
	expect(withdrawn).toContain("Withdrew 1 buffered item(s)");
	const afterWithdraw = withdrawnSteps[2];
	if (
		afterWithdraw?.status !== "success" ||
		afterWithdraw.type !== "runtime" ||
		!("items" in afterWithdraw.result)
	)
		throw new Error("Withdrawal snapshot missing.");
	expect(withdrawnSteps[1]).toMatchObject({
		result: {
			withdrawnItemCount: 1,
		},
	});
	expect(afterWithdraw.result.jobQueue).toEqual([]);
	expect(
		afterWithdraw.result.items.some(
			(item) => item.item.uid === "stone" && item.location.scope === "board",
		),
	).toBe(true);
	const queuedResponse = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "enqueue-again",
					type: "enqueue_line",
					data: {
						ownerItemId,
					},
				},
				{
					id: "autofill-on-tick",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
			],
		},
	});
	const queuedSteps = SettlementSchema.parse(queuedResponse.structuredContent).steps;
	const queuedStep = queuedSteps[0];
	if (queuedStep?.status !== "success" || queuedStep.type !== "enqueue_line")
		throw new Error("Queue result missing.");
	const requestId = queuedStep.result.requestId;
	expect(requestId).toBeDefined();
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
				{
					id: "after-clear",
					type: "runtime",
				},
			],
		},
	});
	const clearedSteps = SettlementSchema.parse(clearedResponse.structuredContent).steps;
	const cleared = textFn(clearedResponse);
	expect(cleared).toContain(
		`Cleared 1 pending request(s) for item instance ${ownerItemId}: ${requestId}.`,
	);
	expect(clearedSteps[0]).toMatchObject({
		result: {
			ownerItemId,
			clearedRequestIds: [
				requestId,
			],
		},
	});
	expect(clearedSteps[1]).toMatchObject({
		result: {
			jobQueue: [],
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

	const runningSteps = SettlementSchema.parse(runningResponse.structuredContent).steps;
	const active = runningSteps[2];
	if (active?.status !== "success" || active.type !== "runtime" || !("jobs" in active.result))
		throw new Error("Active Job snapshot missing.");
	const jobId = active.result.jobs[0]?.id;
	expect(jobId).toBeDefined();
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
				{
					id: "after-cancel",
					type: "runtime",
				},
			],
		},
	});
	const cancelled = textFn(cancelledResponse);
	const cancelledSteps = SettlementSchema.parse(cancelledResponse.structuredContent).steps;
	expect(cancelled).toContain(`Cancelled active Job ${jobId}`);
	expect(cancelledSteps[0]).toMatchObject({
		result: {
			ownerItemId,
			jobId,
			cancelled: true,
		},
	});
	expect(cancelledSteps[1]).toMatchObject({
		result: {
			jobs: [],
		},
	});
});
