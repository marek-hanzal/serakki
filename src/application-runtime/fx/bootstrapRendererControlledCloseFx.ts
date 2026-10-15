import { Effect, Exit, type ManagedRuntime, Option, Scope } from "effect";

import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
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
			ProjectRepository | GameDirectoryCatalog | EditorUnsavedChanges | GameEngineResourceFx,
			never
		>,
		"runPromise" | "runPromiseExit"
	>;
	readonly requestEditorLeaveFx?: Effect.Effect<boolean, never, EditorUnsavedChanges>;
	readonly router: ExitRouter;
}

const actionLoadingCompletionHoldMs = 150;

const waitForActionLoadingCompletionFrameFx = () =>
	Effect.callback<void>((resumeFn) => {
		// A hidden renderer may suspend RAF indefinitely; its finalized Game needs no painted hold.
		if (document.visibilityState === "hidden") {
			resumeFn(Effect.void);
			return;
		}
		let frameId: number | undefined;
		let holdId: number | undefined;
		let remainingFrames = 2;
		const cleanupFn = () => {
			document.removeEventListener("visibilitychange", onVisibilityChangeFn);
			if (frameId !== undefined) window.cancelAnimationFrame(frameId);
			if (holdId !== undefined) window.clearTimeout(holdId);
		};
		const completeFn = () => {
			cleanupFn();
			resumeFn(Effect.void);
		};
		const onVisibilityChangeFn = () => {
			if (document.visibilityState === "hidden") completeFn();
		};
		const onFrameFn = () => {
			frameId = undefined;
			remainingFrames -= 1;
			if (remainingFrames > 0) {
				frameId = window.requestAnimationFrame(onFrameFn);
				return;
			}
			holdId = window.setTimeout(completeFn, actionLoadingCompletionHoldMs);
		};
		document.addEventListener("visibilitychange", onVisibilityChangeFn);
		frameId = window.requestAnimationFrame(onFrameFn);
		return Effect.sync(cleanupFn);
	});

/**
 * Bootstraps the renderer-owned half of the native close handshake.
 *
 * The first callback claims an active or provisional Game before route
 * interruption can orphan it, then delegates final save/disposal to the terminal
 * exit route. The second callback waits for that route's completed presentation
 * frame while the window is visible. This owner coordinates the handshake;
 * it never saves or disposes a Game itself.
 */
export const bootstrapRendererControlledCloseFx = Effect.fn("bootstrapRendererControlledCloseFx")(
	({
		lifecycle,
		requestEditorLeaveFx = Effect.flatMap(EditorUnsavedChanges, (owner) =>
			Effect.promise(() => owner.requestLeaveFn()),
		),
		rendererRuntime,
		router,
	}: Props) =>
		Effect.gen(function* () {
			const scope = yield* Scope.fork(yield* Scope.Scope);
			yield* Effect.gen(function* () {
				let exitPresentationRequired = false;
				const awaitEditorOperationsFn = async () => {
					await rendererRuntime.runPromise(
						Effect.flatMap(ProjectRepository, (repository) => repository.awaitIdleFx),
					);
					await rendererRuntime.runPromise(
						GameDirectoryCatalog.pipe(Effect.flatMap((catalog) => catalog.awaitIdleFx)),
					);
				};
				const requestEditorLeaveFn = async () => {
					if (!(await rendererRuntime.runPromise(requestEditorLeaveFx))) {
						throw new Error(
							"Native close was canceled because the editor has unsaved changes.",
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
								await requestEditorLeaveFn();
								while (true) {
									await awaitEditorOperationsFn();
									const hasDrafts = await rendererRuntime.runPromise(
										Effect.map(EditorUnsavedChanges, (owner) => {
											owner.refreshFn();
											return owner.getSnapshotFn().hasDirtySession;
										}),
									);
									if (!hasDrafts) return;
									// A late Save or another import requires a new idle pass before the final draft check.
									await requestEditorLeaveFn();
								}
							}
							await awaitEditorOperationsFn();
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
							await rendererRuntime.runPromise(
								waitForActionLoadingCompletionFrameFx(),
							);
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
