import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { createElectronEditorMcpBoardBridgeFx } from "~/authoring-mcp/fx/createElectronEditorMcpBoardBridgeFx";
import type { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";

it("cancels the exact native request and stops command producers before shutdown aborts remaining work", async () => {
	const unsubscribeFn = vi.fn();
	const unsubscribeCancelFn = vi.fn();
	const onBoardCommandFn = vi.fn<SerakkiElectronApi.Api["editorMcp"]["onBoardCommandFn"]>(
		() => unsubscribeFn,
	);
	const onBoardCommandCancelFn = vi.fn<
		SerakkiElectronApi.Api["editorMcp"]["onBoardCommandCancelFn"]
	>(() => unsubscribeCancelFn);
	const respondBoardCommandFn =
		vi.fn<SerakkiElectronApi.Api["editorMcp"]["respondBoardCommandFn"]>();
	const signals: AbortSignal[] = [];
	const bridge = await Effect.runPromise(
		createElectronEditorMcpBoardBridgeFx({
			api: {
				onBoardCommandFn,
				onBoardCommandCancelFn,
				respondBoardCommandFn,
			},
			unsavedChanges: {
				requestLeaveFn: async () => true,
			},
			writeAdmission: {
				isNavigationBlockedFn: () => false,
			},
			router: {
				state: {
					status: "idle",
					matches: [],
				},
				navigate: async () => undefined,
			},
			owner: {
				runCommandsFx: () =>
					Effect.die("This cancellation test must not execute Board commands."),
			},
			runEffectFn: (_effect, { signal }) => {
				signals.push(signal);
				return new Promise<BoardCommandBatchResultSchema.Type>((_resolveFn, rejectFn) =>
					signal.addEventListener(
						"abort",
						() => rejectFn(new Error("Request cancelled.")),
						{
							once: true,
						},
					),
				);
			},
		}),
	);
	const listenerFn = onBoardCommandFn.mock.calls[0]?.[0];
	const cancelFn = onBoardCommandCancelFn.mock.calls[0]?.[0];
	if (listenerFn === undefined || cancelFn === undefined)
		throw new Error("Native subscriptions missing.");
	for (const id of [
		"first",
		"second",
	])
		listenerFn({
			id,
			projectId: "project",
			commands: [
				{
					id: "read",
					type: "reset",
				},
			],
		});
	cancelFn("first");
	expect(signals[0]?.aborted).toBe(true);
	expect(signals[1]?.aborted).toBe(false);
	await vi.waitFor(() =>
		expect(respondBoardCommandFn).toHaveBeenCalledWith({
			id: "first",
			result: {
				status: "failed",
				steps: [],
				screenshots: [],
				text: "Request cancelled.",
				failure: {
					requestId: "first",
					code: "cancelled",
					executionStatus: "not_started",
					cancellation: "confirmed",
					message: "Request cancelled.",
				},
			},
		}),
	);
	await Effect.runPromise(bridge.shutdownFx);
	expect(unsubscribeFn).toHaveBeenCalledOnce();
	expect(unsubscribeCancelFn).toHaveBeenCalledOnce();
	expect(signals[1]?.aborted).toBe(true);
	await vi.waitFor(() =>
		expect(respondBoardCommandFn).toHaveBeenCalledWith({
			id: "second",
			result: {
				status: "failed",
				steps: [],
				screenshots: [],
				text: "Request cancelled.",
				failure: {
					requestId: "second",
					code: "cancelled",
					executionStatus: "not_started",
					cancellation: "confirmed",
					message: "Request cancelled.",
				},
			},
		}),
	);
});

it("releases an admitted request stream when cancellation stream registration fails", async () => {
	const unsubscribeFn = vi.fn();
	const failure = new Error("Native cancellation subscription failed.");
	const result = await Effect.runPromise(
		Effect.exit(
			createElectronEditorMcpBoardBridgeFx({
				api: {
					onBoardCommandFn: () => unsubscribeFn,
					onBoardCommandCancelFn: () => {
						throw failure;
					},
					respondBoardCommandFn: () => undefined,
				},
				unsavedChanges: {
					requestLeaveFn: async () => true,
				},
				writeAdmission: {
					isNavigationBlockedFn: () => false,
				},
				router: {
					state: {
						status: "idle",
						matches: [],
					},
					navigate: async () => undefined,
				},
				owner: {
					runCommandsFx: () => Effect.die("No Board execution expected."),
				},
				runEffectFn: () => Promise.reject(new Error("No command expected.")),
			}),
		),
	);
	expect(result._tag).toBe("Failure");
	expect(unsubscribeFn).toHaveBeenCalledOnce();
});
