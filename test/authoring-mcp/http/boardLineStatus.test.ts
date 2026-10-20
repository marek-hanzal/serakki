import { Effect } from "effect";
import { z } from "zod";
import { BoardLineStatusSchema } from "~/editor-board/schema/BoardLineStatusSchema";
import { BoardCommandStepSchema } from "~/editor-board/schema/BoardCommandStepSchema";
import { RuntimeInstancesSchema } from "~/editor-board/schema/RuntimeInstancesSchema";
import { afterEach, expect, it } from "vitest";

import { createManualBoardHarnessFx } from "./support/createManualBoardHarnessFx";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { lineStatusTestConfig, materialDescription } from "./boardLineStatus.test/config";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns the same live owner and Line identities through standalone and batch status", async () => {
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
			config: lineStatusTestConfig,
			resources: editorTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const instancesResponse = await client.callTool({
		name: "runtime_instances_json",
		arguments: {},
	});
	const instancesText = instancesResponse.content.find((part) => part.type === "text")?.text;
	if (instancesText === undefined) throw new Error("Missing instance projection");
	const ownerItemId = RuntimeInstancesSchema.parse(JSON.parse(instancesText)).instances.find(
		(item) => item.itemUid === "water",
	)?.itemId;
	if (ownerItemId === undefined) throw new Error("Missing owner");
	const batchFn = async (commands: unknown[]) => {
		const response = await client.callTool({
			name: "board_command",
			arguments: {
				commands,
			},
		});
		expect(response.isError).not.toBe(true);
		return z
			.object({
				steps: z.array(BoardCommandStepSchema),
			})
			.parse(response.structuredContent).steps;
	};
	const statusFn = (steps: BoardCommandStepSchema.Type[], id: string) => {
		const step = steps.find((step) => step.id === id);
		if (step?.status !== "success" || step.type !== "line_status")
			throw new Error("Missing Line status step");
		return step.result;
	};
	const dispatched = await batchFn([
		{
			id: "request-build",
			type: "enqueue_line",
			data: {
				ownerItemId,
			},
		},
		{
			id: "dispatch",
			type: "tick",
			data: {
				elapsedMs: 1_000,
			},
		},
		{
			id: "request-other",
			type: "enqueue_line",
			data: {
				ownerItemId,
				lineUid: "line:other",
			},
		},
		{
			id: "running-status",
			type: "line_status",
			data: {
				ownerItemId,
			},
		},
	]);
	const running = statusFn(dispatched, "running-status");
	const standalone = await client.callTool({
		name: "line_status",
		arguments: {
			ownerItemId,
		},
	});
	expect(standalone.isError).not.toBe(true);
	expect(BoardLineStatusSchema.parse(standalone.structuredContent)).toEqual(running);
	expect(running.jobs.map(({ lineUid }) => lineUid)).toEqual([
		"line:build",
	]);
	expect(running.requests.map(({ lineUid }) => lineUid)).toEqual([
		"line:other",
	]);
	expect(JSON.stringify(standalone.structuredContent)).not.toContain(materialDescription);
	expect(JSON.stringify(standalone.structuredContent)).not.toContain('"outcome"');
});
