import type { EditorBoardModeSchema } from "~/editor-board/schema/EditorBoardModeSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Cause, Clock, Effect, Exit, Option, Semaphore, SubscriptionRef } from "effect";

import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

import type { EditorBoardGame } from "~/editor-board/type/EditorBoardGame";
import { type EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { createEditorBoardGameFx } from "~/editor-board/fx/createEditorBoardGameFx";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { runBoardCommandBatchFx } from "~/editor-board/fx/runBoardCommandBatchFx";
import type { GameSession } from "~/game-session/type/GameSession";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

export namespace createEditorBoardGameResourceFx {
	export interface Dependencies {
		readonly createResourceFx?: (
			project: ProjectPayloadSchema.Type,
		) => Effect.Effect<EditorBoardGameResource.Resource, unknown, never>;
	}
}

const ownsRevisionFn = (
	resource: GameEngineResource<EditorBoardGame>,
	project: ProjectPayloadSchema.Type,
) =>
	resource.game.projectId === project.projectId &&
	resource.game.projectRevision === project.revision;

const ownsNewerRevisionFn = (
	state: EditorBoardGameResource.State,
	project: ProjectPayloadSchema.Type,
) => {
	if (state.type === "idle") return false;
	if (state.type === "ready") {
		return (
			state.resource.game.projectId === project.projectId &&
			state.resource.game.projectRevision > project.revision
		);
	}
	return state.projectId === project.projectId && state.projectRevision > project.revision;
};

/** Creates the sole serialized owner of ephemeral editor-game sessions. */
export const createEditorBoardGameResourceFx = Effect.fn("createEditorBoardGameResourceFx")(
	(dependencies: createEditorBoardGameResourceFx.Dependencies = {}) =>
		Effect.gen(function* () {
			const diagnostics = yield* ApplicationDiagnostics;
			const resourceUrls = yield* ProjectResourceUrls;
			const clock = yield* Clock.Clock;
			const identityFx = yield* RuntimeIdentityFx;
			const tickClockFx = yield* TickClockFx;
			const lifecycle = yield* Semaphore.make(1);
			const state = yield* SubscriptionRef.make<EditorBoardGameResource.State>({
				type: "idle",
			});
			const manualMode = yield* SubscriptionRef.make(false);
			let isManual = false;
			let current: EditorBoardGameResource.Resource | undefined;
			let sceneCapture:
				| {
						readonly game: GameSession;
						readonly captureFx: Effect.Effect<string, unknown, never>;
				  }
				| undefined;
			const captureWaiters = new Set<{
				readonly game: GameSession;
				readonly resumeFn: (effect: Effect.Effect<string, unknown, never>) => void;
			}>();
			let routedProjectId: string | undefined;
			const createResourceFx =
				dependencies.createResourceFx ??
				((project: ProjectPayloadSchema.Type) =>
					createEditorBoardGameFx({
						project,
						startPaused: isManual,
					}).pipe(
						Effect.provideService(ApplicationDiagnostics, diagnostics),
						Effect.provideService(ProjectResourceUrls, resourceUrls),
						Effect.provideService(Clock.Clock, clock),
						Effect.provideService(RuntimeIdentityFx, identityFx),
						Effect.provideService(TickClockFx, tickClockFx),
						Effect.flatMap((game) => createGameEngineResourceFx(game)),
					));
			const publishFailureFx = (
				project: Pick<ProjectPayloadSchema.Type, "projectId" | "revision">,
				cause: Cause.Cause<unknown>,
			) =>
				Effect.gen(function* () {
					if (Cause.hasInterruptsOnly(cause)) return yield* Effect.failCause(cause);
					const failure = readExactCauseFailureFn(cause);
					yield* SubscriptionRef.set(
						state,
						Option.isSome(failure)
							? {
									type: "failed",
									projectId: project.projectId,
									projectRevision: project.revision,
									error: failure.value,
								}
							: {
									type: "fatal",
									projectId: project.projectId,
									projectRevision: project.revision,
									cause,
								},
					);
					if (Option.isNone(failure)) return yield* Effect.failCause(cause);
				});

			const syncOwnedProjectFx = (project: ProjectPayloadSchema.Type, restart = false) =>
				Effect.gen(function* () {
					const snapshot = yield* SubscriptionRef.get(state);
					if (ownsNewerRevisionFn(snapshot, project)) return;
					if (snapshot.type === "fatal") return yield* Effect.failCause(snapshot.cause);
					if (
						!restart &&
						current !== undefined &&
						ownsRevisionFn(current, project) &&
						snapshot.type === "ready"
					)
						return;
					yield* SubscriptionRef.set(state, {
						type: "loading",
						projectId: project.projectId,
						projectRevision: project.revision,
					});
					if (current !== undefined) {
						const release = yield* Effect.exit(current.game.disposeWithoutSaveFx);
						if (Exit.isFailure(release)) {
							yield* publishFailureFx(project, release.cause);
							return;
						}
						current = undefined;
					}
					const created = yield* Effect.exit(createResourceFx(project));
					if (Exit.isFailure(created)) {
						yield* publishFailureFx(project, created.cause);
						return;
					}
					current = created.value;
					yield* SubscriptionRef.set(state, {
						type: "ready",
						resource: created.value,
					});
				});
			const syncFx: EditorBoardGameResource["syncFx"] = Effect.fn(
				"EditorBoardGameResourceFx.syncFx",
			)((project) =>
				lifecycle.withPermits(1)(
					Effect.gen(function* () {
						routedProjectId = project.projectId;
						yield* syncOwnedProjectFx(project);
					}).pipe(Effect.uninterruptible),
				),
			);
			const resetFx: EditorBoardGameResource["resetFx"] = Effect.fn(
				"EditorBoardGameResourceFx.resetFx",
			)((project, expectedGame) =>
				lifecycle.withPermits(1)(
					Effect.gen(function* () {
						if (routedProjectId !== project.projectId || current?.game !== expectedGame)
							return;
						yield* syncOwnedProjectFx(project, true);
					}).pipe(Effect.uninterruptible),
				),
			);
			const publishFx: EditorBoardGameResource["publishFx"] = Effect.fn(
				"EditorBoardGameResourceFx.publishFx",
			)((project) =>
				lifecycle.withPermits(1)(
					Effect.gen(function* () {
						if (routedProjectId !== project.projectId) return;
						yield* syncOwnedProjectFx(project);
					}).pipe(Effect.uninterruptible),
				),
			);
			const advanceNoopFx: EditorBoardGameResource["advanceNoopFx"] = Effect.fn(
				"EditorBoardGameResourceFx.advanceNoopFx",
			)((project, expectedPreviousRevision) =>
				lifecycle.withPermits(1)(
					Effect.gen(function* () {
						if (routedProjectId !== project.projectId) return;
						const snapshot = yield* SubscriptionRef.get(state);
						if (ownsNewerRevisionFn(snapshot, project)) return;
						const ownedResource = current;
						const ownsSnapshot =
							snapshot.type === "ready" && snapshot.resource === ownedResource;
						const matchesRevision =
							ownedResource?.game.projectId === project.projectId &&
							ownedResource.game.projectRevision === expectedPreviousRevision;
						if (ownedResource === undefined || !ownsSnapshot || !matchesRevision) {
							yield* syncOwnedProjectFx(project);
							return;
						}
						const advanced: EditorBoardGameResource.Resource = {
							...ownedResource,
							game: {
								...ownedResource.game,
								config: project.config,
								projectRevision: project.revision,
							},
						};
						current = advanced;
						yield* SubscriptionRef.set(state, {
							type: "ready",
							resource: advanced,
						});
					}).pipe(Effect.uninterruptible),
				),
			);
			const releaseCurrentFx: EditorBoardGameResource["releaseCurrentFx"] = lifecycle
				.withPermits(1)(
					Effect.gen(function* () {
						routedProjectId = undefined;
						if (current !== undefined) {
							const owned = current;
							const release = yield* Effect.exit(owned.game.disposeWithoutSaveFx);
							if (Exit.isFailure(release)) {
								yield* publishFailureFx(
									{
										projectId: owned.game.projectId,
										revision: owned.game.projectRevision,
									},
									release.cause,
								);
								return yield* Effect.failCause(release.cause);
							}
							current = undefined;
						}
						isManual = false;
						yield* SubscriptionRef.set(manualMode, false);
						yield* SubscriptionRef.set(state, {
							type: "idle",
						});
					}).pipe(Effect.uninterruptible),
				)
				.pipe(Effect.withSpan("EditorBoardGameResourceFx.releaseCurrentFx"));

			const readModeFn = (): EditorBoardModeSchema.Type => {
				if (isManual) return "manual";
				return current?.game.getSnapshotFn().cheats.speedUpGameplay
					? "speed_up"
					: "default";
			};
			const setModeOwnedFx = (mode: EditorBoardModeSchema.Type) =>
				Effect.gen(function* () {
					if (current === undefined)
						return yield* Effect.fail(new Error("Editor Board is not ready."));
					const game = current.game;
					if (mode === "manual") {
						yield* game.runFx(GameLoopFx.pipe(Effect.flatMap((loop) => loop.pause)));
						isManual = true;
						yield* SubscriptionRef.set(manualMode, true);
						return;
					}
					yield* game.runFx(
						setSpeedUpGameplayFx({
							enabled: mode === "speed_up",
						}),
					);
					yield* game.runFx(GameLoopFx.pipe(Effect.flatMap((loop) => loop.resume)));
					isManual = false;
					yield* SubscriptionRef.set(manualMode, false);
				});
			const setModeFx: EditorBoardGameResource["setModeFx"] = (mode) =>
				lifecycle.withPermits(1)(setModeOwnedFx(mode));
			const runCommandsFx: EditorBoardGameResource["runCommandsFx"] = (
				project,
				commands,
				requestId,
			) =>
				lifecycle.withPermits(1)(
					Effect.gen(function* () {
						if (routedProjectId !== project.projectId)
							return yield* Effect.fail(
								new Error("This project no longer owns the Editor Board."),
							);
						yield* syncOwnedProjectFx(project);
						if (current === undefined || !ownsRevisionFn(current, project))
							return yield* Effect.fail(
								new Error(
									"Editor Board could not load the current project revision.",
								),
							);
						const initialSessionId = current.game.diagnosticSessionId;
						const result = yield* runBoardCommandBatchFx({
							project,
							session: current.game,
							commands,
							requestId,
							writeDiagnosticRecordFx: (record) =>
								diagnostics.writeDiagnosticRecordFx({
									...record,
									sessionId: current?.game.diagnosticSessionId,
								}),
							readModeFn,
							resetSessionFx: () =>
								Effect.gen(function* () {
									yield* syncOwnedProjectFx(project, true);
									if (current === undefined || !ownsRevisionFn(current, project))
										return yield* Effect.fail(
											new Error(
												"Editor Board could not reset the current project revision.",
											),
										);
									return current.game;
								}),
							setModeFx: setModeOwnedFx,
							captureBoardFx: (session) =>
								Effect.suspend(() => {
									if (sceneCapture?.game === session)
										return sceneCapture.captureFx;
									return Effect.callback<string, unknown>((resumeFn) => {
										const waiter = {
											game: session,
											resumeFn,
										};
										captureWaiters.add(waiter);
										return Effect.sync(() => {
											captureWaiters.delete(waiter);
										});
									}).pipe(
										Effect.timeoutOrElse({
											duration: 3_000,
											orElse: () =>
												Effect.fail(
													new Error(
														"Open the Editor Board page before taking a screenshot.",
													),
												),
										}),
									);
								}).pipe(
									Effect.timeoutOrElse({
										duration: 15_000,
										orElse: () =>
											Effect.fail(
												new Error(
													"The Board screenshot did not finish rendering.",
												),
											),
									}),
								),
						});
						const evidence = toDiagnosticValueResultFn({
							commands,
							steps: result.steps,
						});
						yield* diagnostics.writeDiagnosticRecordFx({
							category: [
								"editor",
								"board",
							],
							event: "board-command-batch-completed",
							level: result.status === "success" ? "info" : "warning",
							sessionId: current?.game.diagnosticSessionId,
							data: {
								requestId: requestId ?? null,
								initialSessionId: initialSessionId ?? null,
								status: result.status,
								evidence: evidence.value,
								evidenceTruncated: evidence.truncated,
							},
						});
						return result;
					}),
				);

			return {
				state,
				manualMode,
				setModeFx,
				runCommandsFx,
				registerSceneCaptureFn: (game, captureFx) => {
					const registration = {
						game,
						captureFx,
					};
					sceneCapture = registration;
					for (const waiter of captureWaiters) {
						if (waiter.game === game) waiter.resumeFn(captureFx);
					}
					return () => {
						if (sceneCapture === registration) sceneCapture = undefined;
					};
				},
				syncFx,
				resetFx,
				publishFx,
				advanceNoopFx,
				releaseCurrentFx,
				shutdownFx: releaseCurrentFx.pipe(
					Effect.catchCause((cause) =>
						Option.isSome(readExactCauseFailureFn(cause))
							? Effect.void
							: Effect.failCause(cause),
					),
				),
			} satisfies EditorBoardGameResource;
		}),
);
