import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { Effect, SubscriptionRef } from "effect";
import { expect, it, vi } from "vitest";
import type { EditorMcpRequestTransport } from "~/authoring-mcp/service/EditorMcpRequestTransport";
import { createClientEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createClientEditorMcpRequestBridgeFx";
import type { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";

it("cancels the exact native request and stops command producers before shutdown aborts remaining work", async () => {
	const unsubscribeFn = vi.fn();
	const unsubscribeCancelFn = vi.fn();
	const onRequestFn = vi.fn<EditorMcpRequestTransport["onRequestFn"]>(() => unsubscribeFn);
	const onRequestCancelFn = vi.fn<EditorMcpRequestTransport["onRequestCancelFn"]>(
		() => unsubscribeCancelFn,
	);
	const respondRequestFn = vi.fn<EditorMcpRequestTransport["respondRequestFn"]>();
	const signals: AbortSignal[] = [];
	const bridge = await Effect.runPromise(
		createClientEditorMcpRequestBridgeFx({
			refreshProjectFn: async () => {
				throw new Error("Unexpected Refresh in Board-only fixture.");
			},
			api: {
				onRequestFn,
				onRequestCancelFn,
				respondRequestFn,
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
				state: Effect.runSync(
					SubscriptionRef.make<EditorBoardGameResource.State>({
						type: "idle",
					}),
				),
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
	const listenerFn = onRequestFn.mock.calls[0]?.[0];
	const cancelFn = onRequestCancelFn.mock.calls[0]?.[0];
	if (listenerFn === undefined || cancelFn === undefined)
		throw new Error("Native subscriptions missing.");
	for (const id of [
		"first",
		"second",
	])
		listenerFn({
			kind: "board",
			id,
			projectId: "project",
			commands: [
				{
					id: "read",
					type: "reset",
				},
			],
		});
	await Promise.resolve();
	cancelFn("first");
	expect(signals[0]?.aborted).toBe(true);
	expect(signals[1]?.aborted).toBe(false);
	await vi.waitFor(() =>
		expect(respondRequestFn).toHaveBeenCalledWith({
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
		expect(respondRequestFn).toHaveBeenCalledWith({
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
