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

it("keeps active work, pending intent and next-start supplies distinct across both MCP reads", async () => {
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
	const queued = await batchFn([
		{
			id: "request-build",
			type: "enqueue_line",
			data: {
				ownerItemId,
			},
		},
		{
			id: "before-dispatch",
			type: "line_status",
			data: {
				ownerItemId,
			},
		},
	]);
	const waiting = statusFn(queued, "before-dispatch");
	expect(waiting.jobs).toEqual([]);
	expect(waiting.requests).toHaveLength(1);
	expect(waiting.requests[0]?.lineUid).toBe("line:build");
	expect(waiting.queue).toEqual({
		used: 1,
		capacity: 2,
		available: true,
	});
	const dispatched = await batchFn([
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
	expect(running.queue).toEqual({
		used: 2,
		capacity: 2,
		available: false,
	});
	expect(running.jobs).toHaveLength(1);
	expect(running.jobs[0]).toMatchObject({
		lineUid: "line:build",
		durationMs: 2_000,
		status: "running",
		canContinue: true,
		blockers: [],
		materials: {
			consumed: 1,
			reserved: 1,
		},
	});
	const remainingMs = running.jobs[0]!.remainingMs;
	const build = running.lines.find((line) => line.lineUid === "line:build")!;
	expect(build.inputsReady).toBe(false);
	expect(build.enqueue).toEqual({
		allowed: false,
		blockers: [
			{
				type: "queue-full",
			},
		],
	});
	expect(build.start.allowed).toBe(false);
	expect(build.start.blockers).toEqual(
		expect.arrayContaining([
			{
				type: "owner-busy",
			},
			{
				type: "missing-material",
				inputIndex: 0,
				missingQuantity: 1,
			},
		]),
	);
	expect(build.autofill).toMatchObject({
		complete: false,
		missingQuantity: 2,
	});
	expect(JSON.stringify(standalone.structuredContent)).not.toContain(materialDescription);
	expect(JSON.stringify(standalone.structuredContent)).not.toContain('"outcome"');
	const otherRequestId = running.requests.find(
		(request) => request.lineUid === "line:other",
	)?.requestId;
	if (otherRequestId === undefined) throw new Error("Missing other request");
	const progressed = await batchFn([
		{
			id: "clear-other",
			type: "clear_queue",
			data: {
				ownerItemId,
				requestId: otherRequestId,
			},
		},
		{
			id: "advance",
			type: "tick",
			data: {
				elapsedMs: 100,
			},
		},
		{
			id: "later-status",
			type: "line_status",
			data: {
				ownerItemId,
			},
		},
	]);
	expect(statusFn(progressed, "later-status").jobs[0]?.remainingMs).toBe(remainingMs - 100);
	const completed = await batchFn([
		{
			id: "finish-build",
			type: "tick",
			data: {
				elapsedMs: 3_000,
			},
		},
		{
			id: "after-completion",
			type: "line_status",
			data: {
				ownerItemId,
			},
		},
	]);
	const finished = statusFn(completed, "after-completion");
	expect(finished.queue).toEqual({
		used: 0,
		capacity: 2,
		available: true,
	});
	expect(finished.jobs).toEqual([]);
	expect(finished.requests).toEqual([]);
	const buildAfter = finished.lines.find((line) => line.lineUid === "line:build")!;
	expect(buildAfter.enqueue).toEqual({
		allowed: true,
		blockers: [],
	});
	expect(buildAfter.start.allowed).toBe(false);
	expect(buildAfter.start.blockers).toContainEqual({
		type: "missing-material",
		inputIndex: 0,
		missingQuantity: 1,
	});
});
