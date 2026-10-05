import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { createEditorBoardMcpBridgeFx } from "~electron/main/editor-mcp/fx/createEditorBoardMcpBridgeFx";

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
	const bridge = Effect.runSync(createEditorBoardMcpBridgeFx);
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
	electron.listeners.get(SerakkiElectronApi.channels.editorMcpBoardResponse)?.(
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

it("times out an unanswered renderer and cancels its command", async () => {
	vi.useFakeTimers();
	const bridge = Effect.runSync(createEditorBoardMcpBridgeFx);
	const sender = makeSenderFn();
	bridge.setOwnerFn(sender, "A");
	const result = Effect.runPromise(bridge.runFx("A", []));
	const rejection = expect(result).rejects.toThrow("timed out");
	await vi.advanceTimersByTimeAsync(1);
	await vi.advanceTimersByTimeAsync(120_000);
	await rejection;
	expect(sender.send).toHaveBeenCalledWith(
		SerakkiElectronApi.channels.editorMcpBoardCancel,
		expect.any(String),
	);
	bridge.closeFn();
});

it.each([
	false,
	true,
])("validates structured spawn data at native IPC (malformed: %s)", async (malformed) => {
	const bridge = Effect.runSync(createEditorBoardMcpBridgeFx);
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
		? expect(result).rejects.toThrow("Invalid Editor Board response")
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
	electron.listeners.get(SerakkiElectronApi.channels.editorMcpBoardResponse)?.(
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
