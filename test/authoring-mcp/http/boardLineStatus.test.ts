import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";

import { createHeadlessEditorBoardFx } from "~/editor-board/fx/createHeadlessEditorBoardFx";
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
			config: lineStatusTestConfig,
			resources: editorTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const textFn = (result: Awaited<ReturnType<typeof client.callTool>>) =>
		result.content.find((part) => part.type === "text")?.text ?? "";
	const statusResultFn = (log: string) => log.match(/```text\n([\s\S]*?)\n```/)?.[1];
	const boardText = textFn(
		await client.callTool({
			name: "board_snapshot",
			arguments: {},
		}),
	);
	const ownerItemId = boardText.match(/item template:water; live instance:([^\]]+)\]/)?.[1];
	expect(ownerItemId).toBeDefined();
	const queued = textFn(
		await client.callTool({
			name: "board_command",
			arguments: {
				commands: [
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
				],
			},
		}),
	);
	const buildRequestId = queued.match(/Queued request ([^ ]+) for item instance/)?.[1];
	expect(buildRequestId).toBeDefined();
	expect(queued).toContain("Queue: 1/2 slots used (0 active Jobs, 1 pending requests)");
	expect(queued).toContain(
		`Request ${buildRequestId}; owner: ${ownerItemId}; line: Build [line:build]`,
	);
	expect(queued).toContain("Active jobs:\n  none.");
	const dispatched = textFn(
		await client.callTool({
			name: "board_command",
			arguments: {
				commands: [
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
				],
			},
		}),
	);
	const otherRequestId = dispatched.match(/Queued request ([^ ]+) for item instance/)?.[1];
	expect(otherRequestId).toBeDefined();
	const standalone = textFn(
		await client.callTool({
			name: "line_status",
			arguments: {
				ownerItemId,
			},
		}),
	);
	const batchStatus = dispatched.match(
		/ID: "running-status"[\s\S]*?```text\n([\s\S]*?)\n```/,
	)?.[1];
	expect(statusResultFn(standalone)).toBe(batchStatus);
	expect(batchStatus).toContain("Queue: 2/2 slots used (1 active Jobs, 1 pending requests)");
	expect(batchStatus).toContain(
		`Request ${otherRequestId}; owner: ${ownerItemId}; line: Other work [line:other]`,
	);
	expect(batchStatus).toContain("Committed material roots: 2 (1 consumed, 1 reserved)");
	expect(batchStatus).toContain(
		"Inputs for a new start (not the committed inputs of active jobs):",
	);
	expect(batchStatus).toContain("2 required material item(s) missing");
	expect(batchStatus).not.toContain(materialDescription);
	const focused = textFn(
		await client.callTool({
			name: "runtime_snapshot",
			arguments: {
				itemId: ownerItemId,
			},
		}),
	);
	const jobId = focused.match(/"jobs": \[\s*\{\s*"id": "([^"]+)"/)?.[1];
	const remainingMs = focused.match(/"jobs": \[\s*\{[^}]*"remainingMs": (\d+)/)?.[1];
	expect(jobId).toBeDefined();
	expect(remainingMs).toBeDefined();
	expect(batchStatus).toContain(`Job ${jobId}; owner: ${ownerItemId}; line: Build [line:build]`);
	expect(batchStatus).toContain(`Work duration: 2000 ms; work remaining: ${remainingMs} ms`);
	expect(focused).toContain(materialDescription);
	expect(focused).toContain('"jobItems": [');
	const progressed = textFn(
		await client.callTool({
			name: "board_command",
			arguments: {
				commands: [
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
				],
			},
		}),
	);
	const laterRemainingMs = progressed.match(
		/Work duration: 2000 ms; work remaining: (\d+) ms/,
	)?.[1];
	expect(Number(laterRemainingMs)).toBe(Number(remainingMs) - 100);
	const completed = textFn(
		await client.callTool({
			name: "board_command",
			arguments: {
				commands: [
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
				],
			},
		}),
	);
	expect(completed).toContain("Queue: 0/2 slots used (0 active Jobs, 0 pending requests)");
	expect(completed).toContain("Active jobs:\n  none.");
	expect(completed).not.toContain(`Job ${jobId}; owner:`);
	const finalSnapshot = textFn(
		await client.callTool({
			name: "runtime_snapshot",
			arguments: {
				itemId: ownerItemId,
			},
		}),
	);
	expect(finalSnapshot).toContain('"jobs": []');
	expect(finalSnapshot).toContain('"jobItems": []');
});
