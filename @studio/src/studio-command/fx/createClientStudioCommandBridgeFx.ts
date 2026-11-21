// long-file: 312 lines; one client Studio command bridge: project/Board admission, Board navigation, command execution and transport settlement share one router, write admission and shutdown lifetime.
import { Effect, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { match } from "ts-pattern";
import type { StudioCommandTransport } from "~studio/studio-command/service/StudioCommandTransport";

import type { StudioUnsavedChangesService } from "~studio/authoring-session/type/StudioUnsavedChangesService";
import type { ProjectWriteAdmissionService } from "~studio/project-authoring/type/ProjectWriteAdmissionService";

import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import type { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { readProjectFx } from "~studio/project-authoring/fx/readProjectFx";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioCommandRequestSchema } from "~studio/studio-command/schema/StudioCommandRequestSchema";
import type { StudioCommandResultSchema } from "~studio/studio-command/schema/StudioCommandResultSchema";
import type { ProjectRefreshResultSchema } from "~studio/project-authoring/schema/ProjectRefreshResultSchema";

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
		readonly to: "/studio/$projectId/board";
		readonly ignoreBlocker: true;
		readonly params: {
			readonly projectId: string;
		};
	}) => Promise<unknown>;
}

export namespace createClientStudioCommandBridgeFx {
	/** Backend command producers must stop before their Studio Board authority shuts down. */
	export interface Output {
		readonly shutdownFx: Effect.Effect<void>;
	}

	export interface Props {
		readonly api: StudioCommandTransport;
		readonly owner: Pick<StudioBoardGameResource, "state" | "runCommandsFx">;
		readonly router: BoardRouter;
		readonly unsavedChanges: Pick<StudioUnsavedChangesService, "requestLeaveFn">;
		readonly writeAdmission: Pick<ProjectWriteAdmissionService, "isNavigationBlockedFn">;
		readonly runEffectFn: (
			effect: Effect.Effect<
				StudioCommandResultSchema.Type,
				unknown,
				ProjectRepository | AtomRegistry.AtomRegistry
			>,
			options: {
				readonly signal: AbortSignal;
			},
		) => Promise<StudioCommandResultSchema.Type>;
		readonly refreshProjectFn: (
			projectId: string,
			options: {
				readonly signal: AbortSignal;
			},
		) => Promise<ProjectRefreshResultSchema.Type>;
	}
}

/** Owns client Studio request admission, cancellation and transport response settlement. */
export const createClientStudioCommandBridgeFx = Effect.fn("createClientStudioCommandBridgeFx")(
	({
		api,
		owner,
		router,
		unsavedChanges,
		writeAdmission,
		runEffectFn,
		refreshProjectFn,
	}: createClientStudioCommandBridgeFx.Props) =>
		Effect.gen(function* () {
			const ownsProjectFn = (state: BoardRouter["state"], projectId: string) =>
				state.matches.some(
					(match) =>
						match.routeId === "/_app/studio/$projectId" &&
						"projectId" in match.params &&
						match.params.projectId === projectId &&
						match.status === "success",
				);
			const isBoardOpenFn = (state: BoardRouter["state"], projectId: string) =>
				state.matches.some(
					(match) =>
						match.routeId === "/_app/studio/$projectId/board" &&
						"projectId" in match.params &&
						match.params.projectId === projectId &&
						match.status === "success",
				);
			const assertCurrentProjectFx = (projectId: string) =>
				Effect.suspend(() => {
					if (router.state.status === "pending")
						return Effect.fail(
							new Error(
								"Studio navigation is already in progress. Retry once it settles.",
							),
						);
					if (writeAdmission.isNavigationBlockedFn())
						return Effect.fail(
							new Error(
								"Studio requests are blocked by a project operation. No Board commands ran.",
							),
						);
					if (!ownsProjectFn(router.state, projectId))
						return Effect.fail(
							new Error("This project is no longer open in the Studio."),
						);
					return Effect.void;
				});
			const openBoardFx = Effect.fn("StudioCommandBridge.openBoardFx")(function* (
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
						new Error("Studio Board navigation was cancelled. No Board commands ran."),
					);
				yield* assertCurrentProjectFx(projectId);
				// The shared leave decision and live write admission have just allowed this transition.
				// Re-running the history blocker would leave Router's commit Promise pending on rejection.
				yield* Effect.tryPromise({
					try: () =>
						router.navigate({
							to: "/studio/$projectId/board",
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
							"Studio Board navigation did not finish successfully. No Board commands ran.",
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
								throw new Error("Studio request was cancelled before execution.");
							return runEffectFn(
								Effect.gen(function* () {
									StudioCommandRequestSchema.parse(request);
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
									const replacementAtom = StudioProjectReplacementEpochAtom(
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
										// biome-ignore lint/plugin/review-long-condition: Board publication requires the captured route visit, replacement epoch and ready Board to still own the open project together.
										router.state.matches !== routeVisit ||
										registry.get(replacementAtom) !== replacementEpoch ||
										(board.type === "ready" && currentBoard !== board) ||
										!isBoardOpenFn(router.state, request.projectId)
									)
										return yield* Effect.fail(
											new Error(
												"This project no longer owns the open Studio Board. No Board commands ran.",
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
			} satisfies createClientStudioCommandBridgeFx.Output;
		}),
);
