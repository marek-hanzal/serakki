import { Effect, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { match } from "ts-pattern";
import type { EditorMcpRequestTransport } from "~/authoring-mcp/service/EditorMcpRequestTransport";

import type { EditorUnsavedChangesService } from "~/authoring-session/type/EditorUnsavedChangesService";
import type { ProjectWriteAdmissionService } from "~/project-authoring/type/ProjectWriteAdmissionService";

import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { readProjectFx } from "~/project-authoring/fx/readProjectFx";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { EditorMcpRequestSchema } from "~/authoring-mcp/schema/EditorMcpRequestSchema";
import type { EditorMcpResultSchema } from "~/authoring-mcp/schema/EditorMcpResultSchema";
import type { ProjectRefreshResultSchema } from "~/authoring-mcp/schema/ProjectRefreshResultSchema";

interface BoardRouter {
	readonly state: {
		readonly status: string;
		readonly matches: ReadonlyArray<{
			readonly routeId: string;
			readonly params: object;
			readonly status: string;
		}>;
	};
	readonly navigate: (options: {
		readonly to: "/desktop/studio/$projectId/board";
		readonly ignoreBlocker: true;
		readonly params: {
			readonly projectId: string;
		};
	}) => Promise<unknown>;
}

export namespace createClientEditorMcpRequestBridgeFx {
	/** Backend command producers must stop before their Editor Board authority shuts down. */
	export interface Output {
		readonly shutdownFx: Effect.Effect<void>;
	}

	export interface Props {
		readonly api: EditorMcpRequestTransport;
		readonly owner: Pick<EditorBoardGameResource, "state" | "runCommandsFx">;
		readonly router: BoardRouter;
		readonly unsavedChanges: Pick<EditorUnsavedChangesService, "requestLeaveFn">;
		readonly writeAdmission: Pick<ProjectWriteAdmissionService, "isNavigationBlockedFn">;
		readonly runEffectFn: (
			effect: Effect.Effect<
				EditorMcpResultSchema.Type,
				unknown,
				ProjectRepository | AtomRegistry.AtomRegistry
			>,
			options: {
				readonly signal: AbortSignal;
			},
		) => Promise<EditorMcpResultSchema.Type>;
		readonly refreshProjectFn: (
			projectId: string,
			options: {
				readonly signal: AbortSignal;
			},
		) => Promise<ProjectRefreshResultSchema.Type>;
	}
}

/** Owns client Editor request admission, cancellation and transport response settlement. */
export const createClientEditorMcpRequestBridgeFx = Effect.fn(
	"createClientEditorMcpRequestBridgeFx",
)(
	({
		api,
		owner,
		router,
		unsavedChanges,
		writeAdmission,
		runEffectFn,
		refreshProjectFn,
	}: createClientEditorMcpRequestBridgeFx.Props) =>
		Effect.gen(function* () {
			const ownsProjectFn = (state: BoardRouter["state"], projectId: string) =>
				state.matches.some(
					(match) =>
						match.routeId === "/desktop/studio/$projectId" &&
						"projectId" in match.params &&
						match.params.projectId === projectId &&
						match.status === "success",
				);
			const isBoardOpenFn = (state: BoardRouter["state"], projectId: string) =>
				state.matches.some(
					(match) =>
						match.routeId === "/desktop/studio/$projectId/board" &&
						"projectId" in match.params &&
						match.params.projectId === projectId &&
						match.status === "success",
				);
			const assertCurrentProjectFx = (projectId: string) =>
				Effect.suspend(() => {
					if (router.state.status === "pending")
						return Effect.fail(
							new Error(
								"Editor navigation is already in progress. Retry once it settles.",
							),
						);
					if (writeAdmission.isNavigationBlockedFn())
						return Effect.fail(
							new Error(
								"Editor requests are blocked by a project operation. No Board commands ran.",
							),
						);
					if (!ownsProjectFn(router.state, projectId))
						return Effect.fail(
							new Error("This project is no longer open in the Editor."),
						);
					return Effect.void;
				});
			const openBoardFx = Effect.fn("EditorMcpRequestBridge.openBoardFx")(function* (
				projectId: string,
			) {
				yield* assertCurrentProjectFx(projectId);
				if (isBoardOpenFn(router.state, projectId)) return;
				const allowed = yield* Effect.tryPromise({
					try: () => unsavedChanges.requestLeaveFn(),
					catch: (cause) => cause,
				});
				if (!allowed)
					return yield* Effect.fail(
						new Error("Editor Board navigation was cancelled. No Board commands ran."),
					);
				yield* assertCurrentProjectFx(projectId);
				// The shared leave decision and live write admission have just allowed this transition.
				// Re-running the history blocker would leave Router's commit Promise pending on rejection.
				yield* Effect.tryPromise({
					try: () =>
						router.navigate({
							to: "/desktop/studio/$projectId/board",
							params: {
								projectId,
							},
							ignoreBlocker: true,
						}),
					catch: (cause) => cause,
				});
				yield* assertCurrentProjectFx(projectId);
				if (!isBoardOpenFn(router.state, projectId))
					return yield* Effect.fail(
						new Error(
							"Editor Board navigation did not finish successfully. No Board commands ran.",
						),
					);
			});
			let accepting = true;
			const activeCommands = new Map<
				string,
				{
					readonly controller: AbortController;
					readonly settled: Promise<void>;
				}
			>();
			const unsubscribeFn = yield* Effect.sync(() =>
				api.onRequestFn((candidate) => {
					const request = candidate;
					if (!accepting || activeCommands.has(request.id)) return;
					const controller = new AbortController();
					let executionStarted = false;
					// Register accepted ownership before invoking the runtime, including synchronous throws.
					const settled = Promise.resolve()
						.then(() => {
							if (controller.signal.aborted)
								throw new Error("Editor request was cancelled before execution.");
							return runEffectFn(
								Effect.gen(function* () {
									EditorMcpRequestSchema.parse(request);
									if (request.kind === "refresh") {
										yield* assertCurrentProjectFx(request.projectId);
										executionStarted = true;
										// Wait for the inner runtime to settle even when its disk/publish section defers interruption.
										return yield* Effect.uninterruptible(
											Effect.tryPromise({
												try: () =>
													refreshProjectFn(request.projectId, {
														signal: controller.signal,
													}),
												catch: (cause) => cause,
											}),
										);
									}
									const input = BoardCommandSchema.parse({
										commands: request.commands,
									});

									yield* openBoardFx(request.projectId);
									const routeVisit = router.state.matches;
									const registry = yield* AtomRegistry.AtomRegistry;
									const replacementAtom = EditorProjectReplacementEpochAtom(
										request.projectId,
									);
									const replacementEpoch = registry.get(replacementAtom);
									const board = yield* SubscriptionRef.get(owner.state);
									// A successful Save during navigation may have published a newer revision.
									const project = yield* readProjectFx({
										projectId: request.projectId,
									});
									// Bootstrap may become ready during the read; route and hard replacement retire its scope.
									const currentBoard = yield* SubscriptionRef.get(owner.state);
									yield* assertCurrentProjectFx(request.projectId);
									if (
										router.state.matches !== routeVisit ||
										registry.get(replacementAtom) !== replacementEpoch ||
										(board.type === "ready" && currentBoard !== board) ||
										!isBoardOpenFn(router.state, request.projectId)
									)
										return yield* Effect.fail(
											new Error(
												"This project no longer owns the open Editor Board. No Board commands ran.",
											),
										);
									executionStarted = true;
									return yield* owner.runCommandsFx(
										project,
										input.commands,
										request.id,
										currentBoard.type === "ready"
											? currentBoard.resource.game
											: undefined,
									);
								}),
								{
									signal: controller.signal,
								},
							);
						})
						.then(
							(result) =>
								api.respondRequestFn({
									id: request.id,
									result,
								}),
							(cause) =>
								api.respondRequestFn({
									id: request.id,
									result: {
										status: "failed",
										steps: [],
										screenshots: [],
										text:
											cause instanceof Error ? cause.message : String(cause),
										failure: {
											requestId: request.id,
											executionStatus: executionStarted
												? "unknown"
												: "not_started",
											code: match({
												aborted: controller.signal.aborted,
												executionStarted,
											})
												.with(
													{
														aborted: true,
													},
													() => "cancelled" as const,
												)
												.with(
													{
														executionStarted: true,
													},
													() => "execution" as const,
												)
												.otherwise(() => "admission" as const),
											cancellation: controller.signal.aborted
												? "confirmed"
												: "not_requested",
											message:
												cause instanceof Error
													? cause.message
													: String(cause),
										},
									},
								}),
						)
						.finally(() => activeCommands.delete(request.id));
					activeCommands.set(request.id, {
						controller,
						settled,
					});
				}),
			);
			let unsubscribeCancelFn: (() => void) | undefined;
			const shutdownFx = Effect.uninterruptible(
				Effect.gen(function* () {
					accepting = false;
					unsubscribeFn();
					unsubscribeCancelFn?.();
					for (const command of activeCommands.values()) command.controller.abort();
					// Masked Refresh replacement must settle before the document releases its Board.
					yield* Effect.promise(() =>
						Promise.allSettled(
							[
								...activeCommands.values(),
							].map((command) => command.settled),
						),
					);
				}),
			);
			unsubscribeCancelFn = yield* Effect.sync(() =>
				api.onRequestCancelFn((id) => activeCommands.get(id)?.controller.abort()),
			).pipe(Effect.onError(() => shutdownFx));
			return {
				shutdownFx,
			} satisfies createClientEditorMcpRequestBridgeFx.Output;
		}),
);
