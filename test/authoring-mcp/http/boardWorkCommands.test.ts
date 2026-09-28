import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";

import { createHeadlessEditorBoardFx } from "~/editor-board/fx/createHeadlessEditorBoardFx";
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
	let board: Effect.Success<ReturnType<typeof createHeadlessEditorBoardFx>> | undefined;
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		(projectId, commands) =>
			board === undefined
				? Effect.fail(new Error("Board did not start."))
				: board.runFx(projectId, commands),
	);
	board = Effect.runSync(createHeadlessEditorBoardFx(repository));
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
	const initialStatus = textFn(
		await client.callTool({
			name: "line_status",
			arguments: {
				ownerItemId,
			},
		}),
	);
	expect(initialStatus).toContain("Default manual line: Work with stone [line:water:stone]");
	expect(initialStatus).toContain(
		"Autofill source coverage for a new start: complete; 1 Board source item(s) selected",
	);
	expect(initialStatus).toContain("Inputs by zero-based index: 0=");
	const fill = textFn(
		await client.callTool({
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
		}),
	);
	expect(fill).toContain("Autofill scheduled 1 item(s) for input 0");
	expect(fill).toContain('"scope": "delivery"');
	expect(fill).toContain('"jobQueue": []');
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
	const withdrawn = textFn(
		await client.callTool({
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
		}),
	);
	expect(withdrawn).toContain("Withdrew 1 buffered item(s)");
	expect(withdrawn).toContain('"jobQueue": []');
	expect(withdrawn).toContain('"scope": "board"');
	const queued = textFn(
		await client.callTool({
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
		}),
	);
	const requestId = queued.match(/Queued request ([^ ]+) for item instance/)?.[1];
	expect(requestId).toBeDefined();
	const cleared = textFn(
		await client.callTool({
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
		}),
	);
	expect(cleared).toContain(
		`Cleared 1 pending request(s) for item instance ${ownerItemId}: ${requestId}.`,
	);
	expect(cleared).toContain('"jobQueue": []');
	const running = textFn(
		await client.callTool({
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
		}),
	);
	const jobId = running.match(/"jobs": \[\s*\{\s*"id": "([^"]+)"/)?.[1];
	expect(jobId).toBeDefined();
	const cancelled = textFn(
		await client.callTool({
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
		}),
	);
	expect(cancelled).toContain(`Cancelled active Job ${jobId}`);
	expect(cancelled).toContain('"jobs": []');
});
