import { Effect } from "effect";
import { z } from "zod";
import { afterEach, expect, it } from "vitest";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import { BoardCommandStepSchema } from "~/editor-board/schema/BoardCommandStepSchema";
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

it("removes the exact spawned instance and returns its previous location while retaining its sibling", async () => {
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
			config: editorTestPayload.config,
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
	const before = await readRuntime();
	expect(before.items.some((item) => item.id !== itemId && item.item.uid === "water")).toBe(true);
	const removed = await run([
		{
			id: "remove",
			type: "remove_item",
			data: {
				itemId,
			},
		},
	]);
	expect(removed.response.isError).toBe(false);
	expect(removed.steps[0]).toEqual({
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
	});
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
