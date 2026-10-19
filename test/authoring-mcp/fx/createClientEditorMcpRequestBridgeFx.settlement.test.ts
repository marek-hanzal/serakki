import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { Cause, Deferred, Effect, Exit, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";
import { createClientEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createClientEditorMcpRequestBridgeFx";
import type { EditorMcpRequestTransport } from "~/authoring-mcp/service/EditorMcpRequestTransport";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

const createPropsFn = () => {
	const onRequestFn = vi.fn<EditorMcpRequestTransport["onRequestFn"]>(() => () => undefined);
	const respondRequestFn = vi.fn<EditorMcpRequestTransport["respondRequestFn"]>();
	return {
		api: {
			onRequestFn,
			onRequestCancelFn: () => () => undefined,
			respondRequestFn,
		},
		owner: {
			state: Effect.runSync(
				SubscriptionRef.make<EditorBoardGameResource.State>({
					type: "idle",
				}),
			),
			runCommandsFx: () => Effect.die("No Board execution expected."),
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
		refreshProjectFn: async () => {
			throw new Error("No Refresh expected.");
		},
		runEffectFn: (effect, options) =>
			Effect.runPromise(
				effect.pipe(
					Effect.provideService(AtomRegistry.AtomRegistry, AtomRegistry.make()),
					Effect.provideService(ProjectRepository, {
						...UnusedEditorProjectRepository,
						awaitIdleFx: Effect.die("No repository access expected."),
						createProjectFx: () => Effect.die("Unexpected create."),
						deleteItemFx: () => Effect.die("Unexpected delete."),
						listProjectsFx: Effect.die("Unexpected list."),
						readProjectFx: () => Effect.die("Unexpected read."),
						replaceConfigFx: () => Effect.die("Unexpected write."),
						replaceResourceFx: () => Effect.die("Unexpected write."),
						upsertItemFx: () => Effect.die("Unexpected write."),
					}),
				),
				options,
			),
	} satisfies createClientEditorMcpRequestBridgeFx.Props;
};

it("settles synchronous request admission before rolling back a failed cancellation subscription", async () => {
	const props = createPropsFn();
	const events: string[] = [];
	const subscriptionFailure = new Error("Cancel subscription failed.");
	const unsubscribeFn = vi.fn(() => {
		events.push("unsubscribe");
		// A transport may deliver a buffered callback while removing its subscription.
		props.api.onRequestFn.mock.calls[0]?.[0]({
			id: "late",
			kind: "refresh",
			projectId: "project",
		});
	});
	props.api.onRequestFn.mockImplementation((listenerFn) => {
		listenerFn({
			id: "accepted",
			kind: "refresh",
			projectId: "project",
		});
		return unsubscribeFn;
	});
	props.api.respondRequestFn.mockImplementation(() => {
		events.push("response");
	});
	const runEffectFn = vi.fn(props.runEffectFn);
	const exit = await Effect.runPromiseExit(
		createClientEditorMcpRequestBridgeFx({
			...props,
			runEffectFn,
			api: {
				...props.api,
				onRequestCancelFn: () => {
					throw subscriptionFailure;
				},
			},
		}),
	);
	events.push("acquisition-failed");
	if (Exit.isSuccess(exit)) throw new Error("Expected cancellation subscription failure.");
	expect(Cause.squash(exit.cause)).toBe(subscriptionFailure);
	expect(unsubscribeFn).toHaveBeenCalledOnce();
	expect(runEffectFn).not.toHaveBeenCalled();
	expect(events).toEqual([
		"unsubscribe",
		"response",
		"acquisition-failed",
	]);
	expect(props.api.respondRequestFn).toHaveBeenCalledExactlyOnceWith({
		id: "accepted",
		result: expect.objectContaining({
			status: "failed",
			failure: expect.objectContaining({
				code: "cancelled",
				executionStatus: "not_started",
			}),
		}),
	});
});

it("cancels an accepted request before starting its runtime", async () => {
	const props = createPropsFn();
	const onRequestCancelFn = vi.fn<EditorMcpRequestTransport["onRequestCancelFn"]>(
		() => () => undefined,
	);
	const runEffectFn = vi.fn(props.runEffectFn);
	const bridge = await Effect.runPromise(
		createClientEditorMcpRequestBridgeFx({
			...props,
			runEffectFn,
			api: {
				...props.api,
				onRequestCancelFn,
			},
		}),
	);
	const requestFn = props.api.onRequestFn.mock.calls[0]?.[0];
	const cancelFn = onRequestCancelFn.mock.calls[0]?.[0];
	if (requestFn === undefined || cancelFn === undefined)
		throw new Error("Missing request subscriptions.");
	requestFn({
		id: "request",
		kind: "refresh",
		projectId: "project",
	});
	cancelFn("request");
	await Effect.runPromise(bridge.shutdownFx);
	expect(runEffectFn).not.toHaveBeenCalled();
	expect(props.api.respondRequestFn).toHaveBeenCalledExactlyOnceWith({
		id: "request",
		result: expect.objectContaining({
			status: "failed",
			failure: expect.objectContaining({
				code: "cancelled",
				executionStatus: "not_started",
			}),
		}),
	});
});

it.each([
	"malformed",
	"rejected",
	"runtime-throw",
] as const)("settles %s admission without retaining a shutdown waiter", async (mode) => {
	const props = createPropsFn();
	const responded = Deferred.makeUnsafe<void>();
	props.api.respondRequestFn.mockImplementation(() =>
		Effect.runSync(Deferred.succeed(responded, undefined)),
	);
	const bridge = await Effect.runPromise(
		createClientEditorMcpRequestBridgeFx({
			...props,
			runEffectFn:
				mode === "runtime-throw"
					? () => {
							throw new Error("Runtime rejected synchronously.");
						}
					: props.runEffectFn,
		}),
	);
	const requestFn = props.api.onRequestFn.mock.calls[0]?.[0];
	if (requestFn === undefined) throw new Error("Missing request subscription.");
	try {
		requestFn({
			id: "request",
			kind: "board",
			projectId: "closed-project",
			commands:
				mode === "malformed"
					? []
					: [
							{
								id: "reset",
								type: "reset",
							},
						],
		});
		await Effect.runPromise(Deferred.await(responded));
		await Effect.runPromise(bridge.shutdownFx);
		expect(props.api.respondRequestFn).toHaveBeenCalledExactlyOnceWith({
			id: "request",
			result: expect.objectContaining({
				status: "failed",
				failure: expect.objectContaining({
					code: "admission",
					executionStatus: "not_started",
				}),
			}),
		});
	} finally {
		await Effect.runPromise(bridge.shutdownFx);
	}
});
