import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";
import { Effect, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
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

it("releases an admitted request stream when cancellation stream registration fails", async () => {
	const unsubscribeFn = vi.fn();
	const failure = new Error("Native cancellation subscription failed.");
	const result = await Effect.runPromise(
		Effect.exit(
			createClientEditorMcpRequestBridgeFx({
				refreshProjectFn: async () => {
					throw new Error("Unexpected Refresh in Board-only fixture.");
				},
				api: {
					onRequestFn: () => unsubscribeFn,
					onRequestCancelFn: () => {
						throw failure;
					},
					respondRequestFn: () => undefined,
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
					runCommandsFx: () => Effect.die("No Board execution expected."),
				},
				runEffectFn: () => Promise.reject(new Error("No command expected.")),
			}),
		),
	);
	expect(result._tag).toBe("Failure");
	expect(unsubscribeFn).toHaveBeenCalledOnce();
});

it("does not confirm cancellation while the inner Refresh still owns replacement", async () => {
	const onRequestFn = vi.fn<EditorMcpRequestTransport["onRequestFn"]>(() => () => undefined);
	const onRequestCancelFn = vi.fn<EditorMcpRequestTransport["onRequestCancelFn"]>(
		() => () => undefined,
	);
	const respondRequestFn = vi.fn<EditorMcpRequestTransport["respondRequestFn"]>();
	let finishFn: (() => void) | undefined;
	let innerSignal: AbortSignal | undefined;
	const unexpectedFn = () => Effect.die("Refresh must use the host rather than the repository.");
	const repository = {
		...UnusedEditorProjectRepository,
		awaitIdleFx: unexpectedFn(),
		createProjectFx: unexpectedFn,
		deleteItemFx: unexpectedFn,
		listProjectsFx: unexpectedFn(),
		readProjectFx: unexpectedFn,
		replaceConfigFx: unexpectedFn,
		replaceResourceFx: unexpectedFn,
		upsertItemFx: unexpectedFn,
	};
	const refreshProjectFn = vi.fn(
		(
			_projectId: string,
			{
				signal,
			}: {
				signal: AbortSignal;
			},
		) => {
			innerSignal = signal;
			return new Promise<never>((_resolve, reject) => {
				finishFn = () => reject(new Error("Refresh stopped."));
			});
		},
	);
	const bridge = await Effect.runPromise(
		createClientEditorMcpRequestBridgeFx({
			api: {
				onRequestFn,
				onRequestCancelFn,
				respondRequestFn,
			},
			refreshProjectFn,
			owner: {
				state: Effect.runSync(
					SubscriptionRef.make<EditorBoardGameResource.State>({
						type: "idle",
					}),
				),
				runCommandsFx: () => Effect.die("Refresh must not execute Board commands."),
			},
			unsavedChanges: {
				requestLeaveFn: async () => {
					throw new Error("Refresh must not navigate.");
				},
			},
			writeAdmission: {
				isNavigationBlockedFn: () => false,
			},
			router: {
				state: {
					status: "idle",
					matches: [
						{
							routeId: "/desktop/studio/$projectId",
							params: {
								projectId: "project",
							},
							status: "success",
						},
					],
				},
				navigate: async () => {
					throw new Error("Unexpected navigation.");
				},
			},
			runEffectFn: (effect, options) =>
				Effect.runPromise(
					effect.pipe(
						Effect.provideService(AtomRegistry.AtomRegistry, AtomRegistry.make()),
						Effect.provideService(ProjectRepository, repository),
					),
					options,
				),
		}),
	);
	const requestFn = onRequestFn.mock.calls[0]?.[0];
	const cancelFn = onRequestCancelFn.mock.calls[0]?.[0];
	if (!requestFn || !cancelFn) throw new Error("Missing native listeners.");
	requestFn({
		kind: "refresh",
		id: "refresh",
		projectId: "project",
	});
	await vi.waitFor(() => expect(refreshProjectFn).toHaveBeenCalledOnce());
	cancelFn("refresh");
	expect(innerSignal?.aborted).toBe(true);
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
	expect(respondRequestFn).not.toHaveBeenCalled();
	if (!finishFn) throw new Error("Missing inner Refresh completion.");
	finishFn();
	await vi.waitFor(() =>
		expect(respondRequestFn).toHaveBeenCalledWith({
			id: "refresh",
			result: expect.objectContaining({
				status: "failed",
				failure: expect.objectContaining({
					code: "cancelled",
					cancellation: "confirmed",
				}),
			}),
		}),
	);
	await Effect.runPromise(bridge.shutdownFx);
});
