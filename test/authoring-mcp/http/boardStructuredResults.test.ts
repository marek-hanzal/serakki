import { Effect } from "effect";
import { z } from "zod";
import { afterEach, expect, it } from "vitest";
import { BoardCommandStepSchema } from "~/editor-board/schema/BoardCommandStepSchema";
import { RuntimeInstancesSchema } from "~/editor-board/schema/RuntimeInstancesSchema";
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

it("chains exact spawn identities and preserves each step's runtime before Tick and reset", async () => {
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
					...editorTestPayload.config.items,
					timed: {
						...editorTestPayload.config.items.water,
						uid: "timed",
						title: "Timed",
						units: {
							amount: 5,
						},
						lifetime: {
							durationMs: 1000,
						},
					},
				},
			}),
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const spawned = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "spawn",
					type: "spawn_item",
					data: {
						itemUid: "timed",
						space: 0,
						x: 1,
						y: 1,
					},
				},
			],
		},
	});
	const spawn = SettlementSchema.parse(spawned.structuredContent).steps[0];
	if (spawn?.status !== "success" || spawn.type !== "spawn_item")
		throw new Error("Spawn missing.");
	const itemId = spawn.result.itemId;
	const response = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "before",
					type: "instances",
					data: {
						itemIds: [
							itemId,
						],
					},
				},
				{
					id: "full-before",
					type: "runtime",
				},
				{
					id: "tick",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
				{
					id: "after",
					type: "instances",
					data: {
						itemIds: [
							itemId,
						],
					},
				},
				{
					id: "reset",
					type: "reset",
				},
				{
					id: "gone",
					type: "instances",
					data: {
						itemIds: [
							itemId,
						],
					},
				},
			],
		},
	});
	expect(response.isError).toBe(false);
	const steps = SettlementSchema.parse(response.structuredContent).steps;
	expect(steps[0]).toEqual({
		id: "before",
		type: "instances",
		status: "success",
		result: {
			instances: [
				{
					itemId,
					itemUid: "timed",
					title: "Timed",
					location: spawn.result.location,
					remainingUnits: 5,
					remainingDurationMs: 1000,
					termination: null,
				},
			],
			missingItemIds: [],
		},
	});
	const full = steps[1];
	if (full?.status !== "success" || full.type !== "runtime" || !("items" in full.result))
		throw new Error("Full runtime missing.");
	expect(
		full.result.items.find((item) => item.id === itemId)?.schedule?.remainingDurationMs,
	).toBe(1000);
	expect(steps[3]).toMatchObject({
		result: {
			instances: [
				{
					itemId,
					remainingDurationMs: 900,
				},
			],
			missingItemIds: [],
		},
	});
	expect(steps[5]).toEqual({
		id: "gone",
		type: "instances",
		status: "success",
		result: {
			instances: [],
			missingItemIds: [
				itemId,
			],
		},
	});
	expect(response.content.find((part) => part.type === "text")?.text).not.toContain('"lifetime"');
	const read = await client.callTool({
		name: "runtime_instances_json",
		arguments: {
			itemIds: [
				itemId,
			],
		},
	});
	expect(read.isError).not.toBe(true);
	const text = read.content.find((part) => part.type === "text")?.text;
	expect(RuntimeInstancesSchema.parse(JSON.parse(text ?? ""))).toEqual({
		instances: [],
		missingItemIds: [
			itemId,
		],
	});
	const schema = await client.callTool({
		name: "schema",
		arguments: {
			format: "json",
			id: "BoardCommandStepSchema",
		},
	});
	expect(schema.isError).not.toBe(true);
});
