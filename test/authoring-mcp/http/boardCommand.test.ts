import { z } from "zod";
import { BoardCommandStepSchema } from "~/editor-board/schema/BoardCommandStepSchema";
const BoardSettlementSchema = z.object({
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
			config: GameConfigSchema.parse({
				...editorTestPayload.config,
				items: {
					...editorTestPayload.config.items,
					water: {
						...editorTestPayload.config.items.water,
						merge: [
							{
								target: {
									type: "item",
									itemUid: "stone",
								},
								action: "consume",
								effect: "keep",
							},
						],
					},
					stone: {
						...editorTestPayload.config.items.water,
						uid: "stone",
						title: "Stone",
					},
					portal: {
						...editorTestPayload.config.items.water,
						uid: "portal",
						title: "Portal",
						merge: [
							{
								action: "space",
								space: 2,
								effect: "keep",
							},
						],
					},
				},
			}),
			resources: editorTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const currentBoard = await client.callTool({
		name: "board_snapshot",
		arguments: {},
	});
	const currentBoardText = currentBoard.content.find((part) => part.type === "text")?.text ?? "";
	expect(currentBoardText).toContain("Space: 0 (active, current)");
	expect(currentBoardText).toContain("Legend: . = empty and free.");
	const inactiveBoard = await client.callTool({
		name: "board_snapshot",
		arguments: {
			space: 2,
		},
	});
	expect(inactiveBoard.content.find((part) => part.type === "text")?.text).toContain(
		"Space 2 is defined in the project but has not been created",
	);
	const unknownBoard = await client.callTool({
		name: "board_snapshot",
		arguments: {
			space: 99,
		},
	});
	expect(unknownBoard.content.find((part) => part.type === "text")?.text).toContain(
		"Space 99 does not exist in the project or this Board runtime.",
	);
	const fullRuntime = await client.callTool({
		name: "runtime_snapshot",
		arguments: {},
	});
	const fullRuntimeText = fullRuntime.content.find((part) => part.type === "text")?.text ?? "";
	expect(fullRuntimeText).toContain("Complete runtime snapshot (all canonical fields):");
	expect(fullRuntimeText).toContain('"currentSpace": 0');
	const response = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "apply_template-1",
					type: "apply_template",
					data: {
						templateUid: "initial",
						space: 1,
					},
				},
				{
					id: "placed",
					type: "board",
					data: {
						space: 1,
					},
				},
				{
					id: "tick-3",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
				{
					id: "after",
					type: "runtime",
				},
				{
					id: "reset-5",
					type: "reset",
				},
				{
					id: "after-reset",
					type: "board",
					data: {
						space: 1,
					},
				},
			],
		},
	});
	expect(response.isError).toBe(false);
	expect(response.structuredContent).toEqual({
		status: "success",
		executionStatus: "success",
		steps: [
			{
				id: "apply_template-1",
				type: "apply_template",
				status: "success",
				result: {
					templateUid: "initial",
					space: 1,
				},
			},
			{
				id: "placed",
				type: "board",
				status: "success",
				result: {
					space: 1,
					text: expect.any(String),
				},
			},
			{
				id: "tick-3",
				type: "tick",
				status: "success",
				result: {
					elapsedMs: 100,
					steps: 1,
				},
			},
			{
				id: "after",
				type: "runtime",
				status: "success",
				result: expect.objectContaining({
					currentSpace: 0,
				}),
			},
			{
				id: "reset-5",
				type: "reset",
				status: "success",
				result: {
					currentSpace: 0,
				},
			},
			{
				id: "after-reset",
				type: "board",
				status: "success",
				result: {
					space: 1,
					text: expect.any(String),
				},
			},
		],
		screenshotPublicationErrors: [],
	});
	const text = response.content.find((part) => part.type === "text")?.text ?? "";
	expect(text).toContain("# Board command log");
	expect(text).toContain("Board mode at start: manual");
	expect(text).toContain('## 1. apply_template\n\nID: "apply_template-1"\n\nStatus: success');
	expect(text).toContain('## 2. board\n\nID: "placed"\n\nStatus: success');
	expect(text).toContain("Space: 1");
	const boardSection = text.slice(text.indexOf("## 2. board"), text.indexOf("## 3. tick"));
	expect(boardSection).toContain("```text\n");
	expect(boardSection).toContain("\nLegend:");
	expect(boardSection.trimEnd().endsWith("```")).toBe(true);
	expect(text).toContain('## 4. runtime\n\nID: "after"\n\nStatus: success');
	expect(text).toContain('## 5. reset\n\nID: "reset-5"\n\nStatus: success');
	expect(text).toContain('## 6. board\n\nID: "after-reset"\n\nStatus: success');
	expect(text.slice(text.indexOf('ID: "after-reset"'))).toContain(
		"Space 1 does not exist in the project or this Board runtime.",
	);
	const spawn = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "spawn_item-7",
					type: "spawn_item",
					data: {
						itemUid: "water",
						space: 1,
						x: 1,
						y: 1,
					},
				},
				{
					id: "with-water",
					type: "board",
					data: {
						space: 1,
					},
				},
				{
					id: "spawn_item-9",
					type: "spawn_item",
					data: {
						itemUid: "water",
						space: 1,
						x: 1,
						y: 1,
					},
				},
				{
					id: "must-not-run",
					type: "board",
					data: {
						space: 1,
					},
				},
			],
		},
	});
	expect(spawn.isError).toBe(true);
	expect(spawn.structuredContent).toEqual({
		status: "failed",
		executionStatus: "failed",
		steps: [
			{
				id: "spawn_item-7",
				type: "spawn_item",
				status: "success",
				result: {
					itemId: expect.any(String),
					itemUid: "water",
					location: {
						scope: "board",
						space: 1,
						position: {
							x: 1,
							y: 1,
						},
					},
				},
			},
			{
				id: "with-water",
				type: "board",
				status: "success",
				result: {
					space: 1,
					text: expect.any(String),
				},
			},
			{
				id: "spawn_item-9",
				type: "spawn_item",
				status: "failed",
				error: expect.stringContaining("is occupied"),
			},
			{
				id: "must-not-run",
				type: "board",
				status: "skipped",
				error: 'Skipped after command "spawn_item-9" failed.',
			},
		],
		screenshotPublicationErrors: [],
	});
	const spawnText = spawn.content.find((part) => part.type === "text")?.text ?? "";
	expect(spawnText).toContain("Spawned item water [instance:");
	expect(spawnText).toContain('## 2. board\n\nID: "with-water"\n\nStatus: success');
	expect(spawnText).toContain('## 3. spawn_item\n\nID: "spawn_item-9"\n\nStatus: failed');
	expect(spawnText).toContain("Space 1 position (1, 1) is occupied");
	expect(spawnText).toContain('## 4. board\n\nID: "must-not-run"\n\nStatus: skipped');
	const spawnedStep = BoardSettlementSchema.parse(spawn.structuredContent).steps[0];
	if (
		spawnedStep === undefined ||
		spawnedStep.status !== "success" ||
		spawnedStep.type !== "spawn_item"
	)
		throw new Error("Spawn did not settle.");
	const waterId = spawnedStep.result.itemId;
	expect(waterId).toBeDefined();
	const focusedRuntime = await client.callTool({
		name: "runtime_snapshot",
		arguments: {
			itemId: waterId,
		},
	});
	const focusedRuntimeText =
		focusedRuntime.content.find((part) => part.type === "text")?.text ?? "";
	expect(focusedRuntimeText).toContain(`Runtime details for live item instance "${waterId}"`);
	expect(focusedRuntimeText).toContain('"selectedItem"');
	const missingRuntimeItem = await client.callTool({
		name: "runtime_snapshot",
		arguments: {
			itemId: "missing",
		},
	});
	expect(missingRuntimeItem.isError).toBe(true);
	expect(missingRuntimeItem.content.find((part) => part.type === "text")?.text).toContain(
		"does not exist",
	);
	const freeMove = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "move-11",
					type: "move",
					data: {
						itemId: waterId,
						space: 1,
						x: 0,
						y: 1,
					},
				},
				{
					id: "spawn_item-12",
					type: "spawn_item",
					data: {
						itemUid: "stone",
						space: 1,
						x: 1,
						y: 1,
					},
				},
			],
		},
	});
	expect(BoardSettlementSchema.parse(freeMove.structuredContent).steps[0]).toMatchObject({
		status: "success",
		type: "move",
		result: {
			kind: "move",
		},
	});
	const stoneStep = BoardSettlementSchema.parse(freeMove.structuredContent).steps[1];
	if (
		stoneStep === undefined ||
		stoneStep.status !== "success" ||
		stoneStep.type !== "spawn_item"
	)
		throw new Error("Stone spawn did not settle.");
	const stoneId = stoneStep.result.itemId;
	expect(stoneId).toBeDefined();
	const merged = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "move-13",
					type: "move",
					data: {
						itemId: waterId,
						space: 1,
						x: 1,
						y: 1,
					},
				},
				{
					id: "spawn_item-14",
					type: "spawn_item",
					data: {
						itemUid: "water",
						space: 1,
						x: 0,
						y: 1,
					},
				},
			],
		},
	});
	expect(BoardSettlementSchema.parse(merged.structuredContent).steps[0]).toMatchObject({
		status: "success",
		type: "move",
		result: {
			kind: "merge",
		},
	});
	const newWaterStep = BoardSettlementSchema.parse(merged.structuredContent).steps[1];
	if (
		newWaterStep === undefined ||
		newWaterStep.status !== "success" ||
		newWaterStep.type !== "spawn_item"
	)
		throw new Error("Water spawn did not settle.");
	const newWaterId = newWaterStep.result.itemId;
	expect(newWaterId).toBeDefined();
	const swapped = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "move-15",
					type: "move",
					data: {
						itemId: stoneId,
						space: 1,
						x: 0,
						y: 1,
					},
				},
				{
					id: "move-16",
					type: "move",
					data: {
						itemId: stoneId,
						space: 1,
						x: 9,
						y: 9,
					},
				},
				{
					id: "must-not-run-after-reject",
					type: "runtime",
				},
			],
		},
	});
	const swappedText = swapped.content.find((part) => part.type === "text")?.text ?? "";
	expect(BoardSettlementSchema.parse(swapped.structuredContent).steps[0]).toMatchObject({
		status: "success",
		type: "move",
		result: {
			kind: "swap",
		},
	});
	expect(swappedText).toContain('## 2. move\n\nID: "move-16"\n\nStatus: failed');
	expect(swappedText).toContain("Move rejected: invalid-target.");
	expect(swappedText).toContain(
		'## 3. runtime\n\nID: "must-not-run-after-reject"\n\nStatus: skipped',
	);
	expect(BoardSettlementSchema.parse(swapped.structuredContent).steps[0]).toMatchObject({
		result: {
			target: {
				itemId: newWaterId,
			},
		},
	});
	const edited = await client.callTool({
		name: "edit_project_layout",
		arguments: {
			revision: project.revision,
			board: {
				width: 3,
				height: 2,
			},
		},
	});
	expect(edited.isError).not.toBe(true);
	const refreshed = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "after-authoring",
					type: "board",
					data: {
						space: 1,
					},
				},
			],
		},
	});
	const refreshedText = refreshed.content.find((part) => part.type === "text")?.text ?? "";
	expect(refreshedText).toContain("Board mode at start: manual");
	expect(refreshedText).toContain("Space 1 does not exist in the project or this Board runtime.");
	const refreshedRuntime = await client.callTool({
		name: "runtime_snapshot",
		arguments: {},
	});
	expect(refreshedRuntime.content.find((part) => part.type === "text")?.text).not.toContain(
		waterId,
	);
	const oversizedTick = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "tick-19",
					type: "tick",
					data: {
						elapsedMs: 600_100,
					},
				},
			],
		},
	});
	expect(oversizedTick.isError).toBe(true);
	const duplicateIds = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "same",
					type: "runtime",
				},
				{
					id: "same",
					type: "reset",
				},
			],
		},
	});
	expect(duplicateIds.isError).toBe(true);
});

it("enqueues the player's manual line click and reports material coverage before Tick dispatch", async () => {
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
				{
					id: "tick-waiting",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
				{
					id: "after-tick",
					type: "runtime",
					data: {
						itemId: ownerItemId,
					},
				},
			],
		},
	});
	const waitingText = waiting.content.find((part) => part.type === "text")?.text ?? "";
	expect(waitingText).toContain('## 1. enqueue_line\n\nID: "click-default"\n\nStatus: success');
	expect(waitingText).toContain("line line:water:stone");
	expect(waitingText).toContain("Material coverage now: incomplete; 1 material item(s) missing");
	expect(waitingText).toContain("No Job or Autofill has run yet; use tick to dispatch.");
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
	expect(waitingSteps[3]).toMatchObject({
		result: {
			jobs: [],
			queuedJobs: [
				{
					id: queuedRequest.result.requestId,
				},
			],
		},
	});
	const queueFull = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "again",
					type: "enqueue_line",
					data: {
						ownerItemId,
					},
				},
				{
					id: "skipped",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
			],
		},
	});
	expect(queueFull.isError).toBe(true);
	const queueFullText = queueFull.content.find((part) => part.type === "text")?.text ?? "";
	expect(queueFullText).toContain('ID: "again"\n\nStatus: failed');
	expect(queueFullText).toContain('ID: "skipped"\n\nStatus: skipped');
	const autofill = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "material-arrived",
					type: "spawn_item",
					data: {
						itemUid: "stone",
						space: 0,
						x: 1,
						y: 0,
					},
				},
				{
					id: "dispatch-autofill",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
				{
					id: "in-transit",
					type: "runtime",
				},
			],
		},
	});
	const autofillText = autofill.content.find((part) => part.type === "text")?.text ?? "";
	expect(autofillText).toContain('ID: "dispatch-autofill"\n\nStatus: success');
	const inTransit = BoardSettlementSchema.parse(autofill.structuredContent).steps[2];
	if (
		inTransit?.status !== "success" ||
		inTransit.type !== "runtime" ||
		!("items" in inTransit.result)
	)
		throw new Error("Runtime missing.");
	expect(inTransit.result.items).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				location: expect.objectContaining({
					scope: "delivery",
					phase: "outbound",
				}),
			}),
		]),
	);
	expect(inTransit.result.jobQueue).toHaveLength(1);
	await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "reset",
					type: "reset",
				},
			],
		},
	});
	const resetBoard = await client.callTool({
		name: "board_snapshot",
		arguments: {},
	});
	const freshOwnerItemId = resetBoard.content
		.find((part) => part.type === "text")
		?.text?.match(/live instance:([^\]]+)\]/)?.[1];
	expect(freshOwnerItemId).toBeDefined();
	const ready = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "click-line",
					type: "enqueue_line",
					data: {
						ownerItemId: freshOwnerItemId,
						lineUid: "line:water:free",
					},
				},
				{
					id: "dispatch",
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
	const readyText = ready.content.find((part) => part.type === "text")?.text ?? "";
	expect(readyText).toContain('ID: "click-line"\n\nStatus: success');
	expect(readyText).toContain("line line:water:free");
	expect(readyText).toContain(
		"Material coverage now: complete; 0 Board source item(s) available",
	);
	expect(BoardSettlementSchema.parse(ready.structuredContent).steps[2]).toMatchObject({
		result: {
			jobs: [
				expect.objectContaining({
					lineUid: "line:water:free",
				}),
			],
		},
	});
});
