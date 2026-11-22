// long-file: 488 lines; one serialized Studio Board owner: sync, reset, publish, release, mode and command batches share one lifecycle permit, current session, state ref, launch routing and scene-capture registration.
import type { StudioBoardLaunchSearchSchema } from "~studio/studio-board/schema/StudioBoardLaunchSearchSchema";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import type { StudioBoardModeSchema } from "~studio/studio-board/schema/StudioBoardModeSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import {
	Cause,
	Clock,
	Context,
	Effect,
	Exit,
	Option,
	Semaphore,
	SubscriptionRef,
	Tracer,
} from "effect";
import { CurrentStackFrame } from "effect/References";

import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";

import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import { type StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { createStudioBoardGameFx } from "~studio/studio-board/fx/createStudioBoardGameFx";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { runBoardCommandBatchFx } from "~studio/studio-command/fx/runBoardCommandBatchFx";
import { createBoardDirectionFx } from "~studio/studio-command/fx/createBoardDirectionFx";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import { toDiagnosticValueResultFn } from "~/diagnostics/fn/toDiagnosticValueResultFn";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { GameplaySpeedUpMultiplier } from "~/simulation-time/constant/GameplaySpeedUpMultiplier";

const ownsRevisionFn = (
	resource: GameEngineResource<StudioBoardGame>,
	project: ProjectPayloadSchema.Type,
) =>
	resource.game.projectId === project.projectId &&
	resource.game.projectRevision === project.revision;

const ownsNewerRevisionFn = (
	state: StudioBoardGameResource.State,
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

/** Creates the sole serialized owner of ephemeral studio-game sessions. */
export const createStudioBoardGameResourceFx = Effect.fn("createStudioBoardGameResourceFx")(() =>
	Effect.gen(function* () {
		const hostLifecycle = yield* RendererLifecycle;
		const diagnostics = yield* ApplicationDiagnostics;
		const resourceUrls = yield* ProjectResourceUrls;
		const clock = yield* Clock.Clock;
		const identityFx = yield* RuntimeIdentityFx;
		const lifecycle = yield* Semaphore.make(1);
		const state = yield* SubscriptionRef.make<StudioBoardGameResource.State>({
			type: "idle",
		});
		const manualMode = yield* SubscriptionRef.make(false);
		let current: StudioBoardGameResource.Resource | undefined;
		let sceneCapture:
			| {
					readonly game: Pick<GameWorkerClient, "sessionId">;
					readonly captureFx: Effect.Effect<string, unknown, never>;
					readonly canvas?: HTMLCanvasElement;
					readonly waitForSpaceFx?: (
						space: number,
					) => Effect.Effect<void, unknown, never>;
			  }
			| undefined;
		const captureWaiters = new Set<{
			readonly game: Pick<GameWorkerClient, "sessionId">;
			readonly resumeFn: (
				effect: Effect.Effect<NonNullable<typeof sceneCapture>, unknown, never>,
			) => void;
		}>();
		let routedProjectId: string | undefined;
		let launch: StudioBoardLaunchSearchSchema.Type | undefined;
		const createResourceFx = (project: ProjectPayloadSchema.Type, spaceUid = launch?.space) =>
			SubscriptionRef.get(manualMode).pipe(
				Effect.flatMap((startPaused) =>
					createStudioBoardGameFx({
						project,
						startPaused,
						spaceUid,
						launchId: launch?.launch,
					}),
				),
				Effect.provideService(RendererLifecycle, hostLifecycle),
				Effect.provideService(ApplicationDiagnostics, diagnostics),
				Effect.provideService(ProjectResourceUrls, resourceUrls),
				Effect.provideService(Clock.Clock, clock),
				Effect.provideService(RuntimeIdentityFx, identityFx),
				Effect.flatMap((game) => createGameEngineResourceFx(game)),
				// Session callbacks and finalizers retain their acquisition Context. A tool or
				// route caller's trace can retain earlier sessions and completed screenshot batches.
				Effect.updateContext((context: Context.Context<never>) =>
					Context.omit(Tracer.ParentSpan, CurrentStackFrame)(context),
				),
			);
		const publishFailureFx = (
			project: Pick<ProjectPayloadSchema.Type, "projectId" | "revision">,
			cause: Cause.Cause<unknown>,
		) =>
			Effect.gen(function* () {
				if (Cause.hasInterruptsOnly(cause)) return yield* Effect.failCause(cause);
				const recoverable = Option.isSome(readExactCauseFailureFn(cause));
				yield* SubscriptionRef.set(
					state,
					recoverable
						? {
								type: "failed",
								projectId: project.projectId,
								projectRevision: project.revision,
							}
						: {
								type: "fatal",
								projectId: project.projectId,
								projectRevision: project.revision,
								cause,
							},
				);
				if (!recoverable) return yield* Effect.failCause(cause);
			});

		const syncOwnedProjectFx = (
			project: ProjectPayloadSchema.Type,
			restart = false,
			spaceUid?: number,
		) =>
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
				const created = yield* Effect.exit(createResourceFx(project, spaceUid));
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
		const syncFx: StudioBoardGameResource["syncFx"] = Effect.fn(
			"StudioBoardGameResourceFx.syncFx",
		)((project, requestedLaunch) =>
			lifecycle.withPermits(1)(
				Effect.gen(function* () {
					if (ownsNewerRevisionFn(yield* SubscriptionRef.get(state), project)) return;
					if (
						requestedLaunch?.space !== undefined &&
						!project.config.spaces?.some((space) => space.uid === requestedLaunch.space)
					)
						return yield* Effect.fail(
							new Error(`Unknown Studio Board Space: ${requestedLaunch.space}`),
						);
					const fresh =
						requestedLaunch?.launch !== undefined &&
						(routedProjectId !== project.projectId ||
							launch?.launch !== requestedLaunch.launch);
					if (routedProjectId !== project.projectId) launch = undefined;
					routedProjectId = project.projectId;
					if (fresh) {
						launch = requestedLaunch;
						yield* SubscriptionRef.set(manualMode, requestedLaunch.paused ?? false);
					}
					yield* syncOwnedProjectFx(project, fresh);
				}).pipe(Effect.uninterruptible),
			),
		);
		const resetFx: StudioBoardGameResource["resetFx"] = Effect.fn(
			"StudioBoardGameResourceFx.resetFx",
		)((project, expectedGame) =>
			lifecycle.withPermits(1)(
				Effect.gen(function* () {
					if (routedProjectId !== project.projectId || current?.game !== expectedGame)
						return;
					yield* syncOwnedProjectFx(project, true);
				}).pipe(Effect.uninterruptible),
			),
		);
		const publishFx: StudioBoardGameResource["publishFx"] = Effect.fn(
			"StudioBoardGameResourceFx.publishFx",
		)((project) =>
			lifecycle.withPermits(1)(
				Effect.gen(function* () {
					if (routedProjectId !== project.projectId) return;
					yield* syncOwnedProjectFx(project);
				}).pipe(Effect.uninterruptible),
			),
		);
		const releaseCurrentFx: StudioBoardGameResource["releaseCurrentFx"] = lifecycle
			.withPermits(1)(
				Effect.gen(function* () {
					routedProjectId = undefined;
					launch = undefined;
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
					yield* SubscriptionRef.set(manualMode, false);
					yield* SubscriptionRef.set(state, {
						type: "idle",
					});
				}).pipe(Effect.uninterruptible),
			)
			.pipe(Effect.withSpan("StudioBoardGameResourceFx.releaseCurrentFx"));

		const readModeFn = (): StudioBoardModeSchema.Type => {
			if (SubscriptionRef.getUnsafe(manualMode)) return "manual";
			return (current?.game.getStatusFn().playback.speedMultiplier ?? 1) > 1
				? "speed_up"
				: "default";
		};
		const setModeOwnedFx = (mode: StudioBoardModeSchema.Type) =>
			Effect.gen(function* () {
				if (current === undefined)
					return yield* Effect.fail(new Error("Studio Board is not ready."));
				const game = current.game;
				if (mode === "manual") {
					yield* Effect.tryPromise(() => game.setSimulationModeFn("manual"));
					yield* SubscriptionRef.set(manualMode, true);
					return;
				}
				yield* requestGameWorkerFx({
					game,
					request: {
						op: "playback.setSpeed",
						payload: {
							speedMultiplier: mode === "speed_up" ? GameplaySpeedUpMultiplier : 1,
						},
					},
				});
				yield* Effect.tryPromise(() => game.setSimulationModeFn("automatic"));
				yield* SubscriptionRef.set(manualMode, false);
			}).pipe(
				// Once admitted, playback and its Manual owner settle before replacement or release.
				Effect.uninterruptible,
			);
		const setModeFx: StudioBoardGameResource["setModeFx"] = (mode, expectedGame) =>
			lifecycle.withPermits(1)(
				Effect.suspend(() =>
					current?.game !== expectedGame ? Effect.void : setModeOwnedFx(mode),
				),
			);

		const readSceneFx = (game: Pick<GameWorkerClient, "sessionId">) =>
			Effect.suspend(() => {
				if (sceneCapture?.game === game) return Effect.succeed(sceneCapture);
				return Effect.callback<NonNullable<typeof sceneCapture>, unknown>((resumeFn) => {
					const waiter = {
						game,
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
									"Open the Studio Board page before observing its canvas.",
								),
							),
					}),
				);
			});

		const runCommandsFx: StudioBoardGameResource["runCommandsFx"] = (
			project,
			commands,
			requestId,
			expectedGame,
		) =>
			lifecycle.withPermits(1)(
				Effect.gen(function* () {
					if (
						routedProjectId !== project.projectId ||
						(expectedGame !== undefined && current?.game !== expectedGame)
					)
						return yield* Effect.fail(
							new Error("This project no longer owns the Studio Board."),
						);
					yield* syncOwnedProjectFx(project);
					if (current === undefined || !ownsRevisionFn(current, project))
						return yield* Effect.fail(
							new Error("Studio Board could not load the current project revision."),
						);
					const initialSessionId = current.game.diagnosticSessionId;
					const result = yield* runBoardCommandBatchFx({
						project,
						session: current.game,
						commands,
						requestId,
						createDirectionFx: (session, commands) =>
							Effect.gen(function* () {
								const scene = yield* readSceneFx(session);
								const game = current?.game;
								if (scene.canvas === undefined || game !== session)
									return yield* Effect.fail(
										new Error(
											"The mounted Studio Board cannot accept directing.",
										),
									);
								if (scene.waitForSpaceFx !== undefined)
									yield* scene.waitForSpaceFx(game.getStatusFn().currentSpace);
								return yield* createBoardDirectionFx({
									canvas: scene.canvas,
									game,
									commands,
									isCurrentFn: () =>
										current?.game === game &&
										sceneCapture === scene &&
										routedProjectId === project.projectId,
								});
							}),
						writeDiagnosticRecordFx: (record) =>
							diagnostics.writeDiagnosticRecordFx({
								...record,
								sessionId: current?.game.diagnosticSessionId,
							}),
						readModeFn,
						resetSessionFx: (spaceUid) =>
							Effect.gen(function* () {
								if (
									spaceUid !== undefined &&
									!project.config.spaces.some((space) => space.uid === spaceUid)
								)
									return yield* Effect.fail(
										new Error(`Unknown Studio Board Space: ${spaceUid}`),
									);
								yield* syncOwnedProjectFx(project, true, spaceUid);
								if (current === undefined || !ownsRevisionFn(current, project))
									return yield* Effect.fail(
										new Error(
											"Studio Board could not reset the current project revision.",
										),
									);
								return current.game;
							}),
						setModeFx: setModeOwnedFx,
						showSpaceFx: (session, space) =>
							readSceneFx(session).pipe(
								Effect.flatMap((scene) =>
									scene.waitForSpaceFx === undefined
										? Effect.fail(
												new Error(
													"The mounted Board cannot confirm Space navigation.",
												),
											)
										: scene.waitForSpaceFx(space),
								),
								Effect.timeoutOrElse({
									duration: 15_000,
									orElse: () =>
										Effect.fail(
											new Error(
												"The Board did not finish displaying the requested Space.",
											),
										),
								}),
							),
						captureBoardFx: (session) =>
							readSceneFx(session).pipe(
								Effect.flatMap((scene) => scene.captureFx),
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
							"studio",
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
			registerSceneCaptureFn: (
				game,
				captureFx,
				waitForSpaceFx?: (space: number) => Effect.Effect<void, unknown, never>,
				canvas?: HTMLCanvasElement,
			) => {
				const registration = {
					game,
					captureFx,
					waitForSpaceFx,
					canvas,
				};
				sceneCapture = registration;
				for (const waiter of captureWaiters) {
					if (waiter.game === game) {
						captureWaiters.delete(waiter);
						waiter.resumeFn(Effect.succeed(registration));
					}
				}
				return () => {
					if (sceneCapture === registration) sceneCapture = undefined;
				};
			},
			syncFx,
			resetFx,
			publishFx,
			releaseCurrentFx,
			shutdownFx: releaseCurrentFx.pipe(
				Effect.catchCause((cause) =>
					Option.isSome(readExactCauseFailureFn(cause))
						? Effect.void
						: Effect.failCause(cause),
				),
			),
		} satisfies StudioBoardGameResource;
	}),
);
