import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import type { DiagnosticRecord } from "~electron/contract/diagnostics/DiagnosticRecord";
import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { createEditorMcpRequestBridgeFx } from "~electron/main/editor-mcp/fx/createEditorMcpRequestBridgeFx";

const electron = vi.hoisted(() => {
	const listeners = new Map<
		string,
		(
			event: {
				sender: unknown;
			},
			response: unknown,
		) => void
	>();
	return {
		listeners,
		module: {
			ipcMain: {
				on: (
					channel: string,
					listener: (
						event: {
							sender: unknown;
						},
						response: unknown,
					) => void,
				) => {
					listeners.set(channel, listener);
				},
				off: (channel: string) => {
					listeners.delete(channel);
				},
			},
		},
	};
});

vi.mock("electron", () => electron.module);

afterEach(() => {
	vi.useRealTimers();
	electron.listeners.clear();
});

const makeSenderFn = () => ({
	send: vi.fn(),
	isDestroyed: () => false,
});

it("does not cancel project B when project A clears the same renderer later", async () => {
	const bridge = Effect.runSync(
		createEditorMcpRequestBridgeFx({
			writeDiagnosticRecordFx: () => Effect.void,
		}),
	);
	const sender = makeSenderFn();
	bridge.setOwnerFn(sender, "A");
	bridge.setOwnerFn(sender, "B");
	const result = Effect.runPromise(
		bridge.runFx("B", [
			{
				id: "read",
				type: "runtime",
				data: {
					itemId: "missing",
				},
			},
		]),
	);
	await vi.waitFor(() => expect(sender.send).toHaveBeenCalledOnce());
	const request: unknown = vi.mocked(sender.send).mock.calls[0]?.[1];
	if (
		typeof request !== "object" ||
		request === null ||
		!("id" in request) ||
		typeof request.id !== "string"
	)
		throw new Error("Missing board request ID.");
	bridge.clearOwnerFn(sender, "A");
	electron.listeners.get(SerakkiElectronApi.channels.editorMcpResponse)?.(
		{
			sender,
		},
		{
			id: request.id,
			result: {
				status: "failed",
				steps: [
					{
						id: "read",
						type: "runtime",
						status: "failed",
						error: "Missing item",
					},
				],
				text: "B failed",
				screenshots: [],
			},
		},
	);
	await expect(result).resolves.toEqual({
		status: "failed",
		steps: [
			{
				id: "read",
				type: "runtime",
				status: "failed",
				error: "Missing item",
			},
		],
		text: "B failed",
		screenshots: [],
	});
	bridge.closeFn();
});

it("reports timeout cancellation as requested and retains late acknowledgement without resettling", async () => {
	vi.useFakeTimers();
	const records: DiagnosticRecord[] = [];
	const bridge = Effect.runSync(
		createEditorMcpRequestBridgeFx({
			writeDiagnosticRecordFx: (record) =>
				Effect.sync(() => {
					records.push(record);
				}),
		}),
	);
	const sender = makeSenderFn();
	bridge.setOwnerFn(sender, "A");
	const result = Effect.runPromise(bridge.runFx("A", []));
	await vi.advanceTimersByTimeAsync(1);
	await vi.advanceTimersByTimeAsync(120_000);
	const settlement = await result;
	expect(settlement).toMatchObject({
		status: "failed",
		steps: [],
		failure: {
			code: "timeout",
			executionStatus: "unknown",
			cancellation: "requested",
		},
	});
	const request: unknown = sender.send.mock.calls[0]?.[1];
	if (
		typeof request !== "object" ||
		request === null ||
		!("id" in request) ||
		typeof request.id !== "string"
	)
		throw new Error("Missing request ID.");
	expect(sender.send).toHaveBeenCalledWith(
		SerakkiElectronApi.channels.editorMcpCancel,
		request.id,
	);
	electron.listeners.get(SerakkiElectronApi.channels.editorMcpResponse)?.(
		{
			sender,
		},
		{
			id: request.id,
			result: {
				status: "failed",
				steps: [],
				screenshots: [],
				text: "Interrupted",
				failure: {
					code: "cancelled",
					executionStatus: "unknown",
					requestId: request.id,
					cancellation: "confirmed",
					message: "Interrupted",
				},
			},
		},
	);
	await vi.advanceTimersByTimeAsync(1);
	expect(records.filter((record) => record.event === "mcp-request-failed")).toHaveLength(1);
	expect(records.find((record) => record.event === "mcp-request-late-response")?.data).toEqual({
		requestId: request.id,
		executionStatus: "unknown",
		cancellation: "confirmed",
	});
	expect(settlement).toMatchObject({
		failure: {
			cancellation: "requested",
		},
	});
	bridge.closeFn();
});

it("settles native admission even when the diagnostic observer defects", async () => {
	const writeFn = vi.fn(() => Effect.die("Diagnostic failure"));
	const bridge = Effect.runSync(
		createEditorMcpRequestBridgeFx({
			writeDiagnosticRecordFx: writeFn,
		}),
	);
	const result = await Effect.runPromise(bridge.runFx("missing", []));
	expect(result).toMatchObject({
		status: "failed",
		steps: [],
		failure: {
			code: "admission",
			executionStatus: "not_started",
			cancellation: "not_requested",
		},
	});
	expect(writeFn).toHaveBeenCalledTimes(2);
	bridge.closeFn();
});

it.each([
	false,
	true,
])("validates structured spawn data at native IPC (malformed: %s)", async (malformed) => {
	const bridge = Effect.runSync(
		createEditorMcpRequestBridgeFx({
			writeDiagnosticRecordFx: () => Effect.void,
		}),
	);
	const sender = makeSenderFn();
	bridge.setOwnerFn(sender, "A");
	const result = Effect.runPromise(
		bridge.runFx("A", [
			{
				id: "spawn",
				type: "spawn_item",
				data: {
					itemUid: "water",
					space: 0,
					x: 1,
					y: 2,
				},
			},
		]),
	);
	const rejection = malformed
		? expect(result).resolves.toMatchObject({
				status: "failed",
				failure: {
					code: "invalid_response",
					executionStatus: "unknown",
				},
			})
		: undefined;
	await vi.waitFor(() => expect(sender.send).toHaveBeenCalledOnce());
	const request: unknown = sender.send.mock.calls[0]?.[1];
	if (
		typeof request !== "object" ||
		request === null ||
		!("id" in request) ||
		typeof request.id !== "string"
	)
		throw new Error("Missing request.");
	const outcome = {
		status: "success",
		steps: [
			{
				id: "spawn",
				type: "spawn_item",
				status: "success",
				result: {
					itemId: malformed ? 123 : "live-water",
					itemUid: "water",
					location: {
						scope: "board",
						space: 0,
						position: {
							x: 1,
							y: 2,
						},
					},
				},
			},
		],
		text: "spawned",
		screenshots: [],
	};
	electron.listeners.get(SerakkiElectronApi.channels.editorMcpResponse)?.(
		{
			sender,
		},
		{
			id: request.id,
			result: outcome,
		},
	);
	if (rejection !== undefined) await rejection;
	else await expect(result).resolves.toEqual(outcome);
	bridge.closeFn();
});

it("settles Refresh only from the exact owning renderer and rejects mismatched project identity", async () => {
	const bridge = Effect.runSync(
		createEditorMcpRequestBridgeFx({
			writeDiagnosticRecordFx: () => Effect.void,
		}),
	);
	const sender = makeSenderFn();
	bridge.setOwnerFn(sender, "project");
	const result = {
		status: "refreshed" as const,
		projectId: "project",
		revision: 4,
		itemCount: 2,
		resourceCount: 3,
	};
	for (const projectId of [
		"project",
		"other",
	]) {
		const response = Effect.runPromiseExit(bridge.refreshProjectFx("project"));
		await vi.waitFor(() =>
			expect(sender.send).toHaveBeenCalledTimes(projectId === "project" ? 1 : 2),
		);
		const request = sender.send.mock.calls.at(-1)?.[1];
		expect(request).toMatchObject({
			kind: "refresh",
			projectId: "project",
		});
		const respondFn = electron.listeners.get(SerakkiElectronApi.channels.editorMcpResponse);
		if (!respondFn) throw new Error("Missing response listener.");
		respondFn(
			{
				sender: makeSenderFn(),
			},
			{
				id: request.id,
				result,
			},
		);
		let settled = false;
		void response.then(() => {
			settled = true;
		});
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(settled).toBe(false);
		respondFn(
			{
				sender,
			},
			{
				id: request.id,
				result: {
					...result,
					projectId,
				},
			},
		);
		const exit = await response;
		if (projectId === "project")
			expect(exit).toMatchObject({
				value: result,
			});
		else expect(exit._tag).toBe("Failure");
	}
	bridge.closeFn();
});
