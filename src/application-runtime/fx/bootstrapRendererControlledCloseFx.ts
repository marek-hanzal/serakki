import { Effect, Exit, type ManagedRuntime, Option, Scope } from "effect";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";

import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { StudioUnsavedChanges } from "~/authoring-session/service/StudioUnsavedChanges";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

interface ExitRouter {
	readonly navigate: (options: {
		readonly params: {
			readonly packageId: string;
		};
		readonly replace: true;
		readonly to: "/desktop/game/$packageId/action/exit";
	}) => Promise<unknown>;
}

interface Props {
	readonly lifecycle: Pick<
		Window["serakki"]["lifecycle"],
		"onBeforeCloseFn" | "onBeforeCloseReadyFn"
	>;
	readonly rendererRuntime: Pick<
		ManagedRuntime.ManagedRuntime<
			ProjectRepository | GameDirectoryCatalog | StudioUnsavedChanges | GameEngineResourceFx,
			never
		>,
		"runPromise" | "runPromiseExit"
	>;
	readonly requestStudioLeaveFx?: Effect.Effect<boolean, never, StudioUnsavedChanges>;
	readonly router: ExitRouter;
}

/**
 * Bootstraps the renderer-owned half of the native close handshake.
 *
 * The first callback claims an active or provisional Game before route
 * interruption can orphan it, then delegates final save/disposal to the terminal
 * exit route. The second callback waits for that route's View Transition while the window is visible. This owner coordinates the handshake;
 * it never saves or disposes a Game itself.
 */
export const bootstrapRendererControlledCloseFx = Effect.fn("bootstrapRendererControlledCloseFx")(
	({
		lifecycle,
		requestStudioLeaveFx = Effect.flatMap(StudioUnsavedChanges, (owner) =>
			Effect.promise(() => owner.requestLeaveFn()),
		),
		rendererRuntime,
		router,
	}: Props) =>
		Effect.gen(function* () {
			const scope = yield* Scope.fork(yield* Scope.Scope);
			yield* Effect.gen(function* () {
				let exitPresentationRequired = false;
				const awaitStudioOperationsFn = async () => {
					await rendererRuntime.runPromise(
						Effect.flatMap(ProjectRepository, (repository) => repository.awaitIdleFx),
					);
					await rendererRuntime.runPromise(
						GameDirectoryCatalog.pipe(Effect.flatMap((catalog) => catalog.awaitIdleFx)),
					);
				};
				const requestStudioLeaveFn = async () => {
					if (!(await rendererRuntime.runPromise(requestStudioLeaveFx))) {
						throw new Error(
							"Native close was canceled because the Studio has unsaved changes.",
						);
					}
				};

				yield* Effect.acquireRelease(
					Effect.sync(() =>
						lifecycle.onBeforeCloseFn(async () => {
							exitPresentationRequired = false;
							const exit = await rendererRuntime.runPromiseExit(
								GameEngineResourceFx.pipe(
									Effect.flatMap((service) => service.claimForCloseFx),
								),
							);
							if (Exit.isFailure(exit)) {
								const failure = readExactCauseFailureFn(exit.cause);
								throw Option.isSome(failure) ? failure.value : exit.cause;
							}
							const resource = exit.value;
							if (resource === null) {
								await requestStudioLeaveFn();
								while (true) {
									await awaitStudioOperationsFn();
									const hasDrafts = await rendererRuntime.runPromise(
										Effect.map(StudioUnsavedChanges, (owner) => {
											owner.refreshFn();
											return owner.getSnapshotFn().hasDirtySession;
										}),
									);
									if (!hasDrafts) return;
									// A late Save or another import requires a new idle pass before the final draft check.
									await requestStudioLeaveFn();
								}
							}
							await awaitStudioOperationsFn();
							exitPresentationRequired = true;
							// Route ownership keeps finalization identical for UI-requested and native close.
							await router.navigate({
								to: "/desktop/game/$packageId/action/exit",
								params: {
									packageId: resource.game.directory.packageId,
								},
								replace: true,
							});
						}),
					),
					(removeFn) => Effect.sync(removeFn),
				);
				yield* Effect.acquireRelease(
					Effect.sync(() =>
						lifecycle.onBeforeCloseReadyFn(async () => {
							if (!exitPresentationRequired) return;
							// Visible close retains the completed paint; hidden close can finish without renderer frames.
							await rendererRuntime.runPromise(waitForActiveViewTransitionFx());
						}),
					),
					(removeFn) => Effect.sync(removeFn),
				);
			}).pipe(
				Effect.provideService(Scope.Scope, scope),
				Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
			);
		}),
);
