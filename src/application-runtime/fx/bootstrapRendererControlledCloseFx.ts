import { Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { SerapackCatalogOwnerAtom } from "~/serapack-catalog/atom/SerapackCatalogOwnerAtom";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import type { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

interface ExitRouter {
	readonly navigate: (options: {
		readonly params: {
			readonly packageId: string;
		};
		readonly replace: true;
		readonly to: "/game/$packageId/action/exit";
	}) => Promise<unknown>;
}

interface Props {
	readonly lifecycle: Pick<
		Window["serakki"]["lifecycle"],
		"onBeforeCloseFn" | "onBeforeCloseReadyFn"
	>;
	readonly rendererRuntime: typeof RendererRuntime;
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
		Effect.sync(() => {
			let exitPresentationRequired = false;
			const awaitEditorOperationsFn = async () => {
				await rendererRuntime.runPromise(
					Effect.flatMap(ProjectRepository, (repository) => repository.awaitIdleFx),
				);
				const catalog = await rendererRuntime.runPromise(
					Atom.get(SerapackCatalogOwnerAtom),
				);
				if (catalog !== undefined) await rendererRuntime.runPromise(catalog.awaitIdleFx);
			};

			const removeBeforeCloseFn = lifecycle.onBeforeCloseFn(async () => {
				exitPresentationRequired = false;
				const exit = await rendererRuntime.runPromiseExit(
					GameEngineResourceFx.pipe(Effect.flatMap((service) => service.claimForCloseFx)),
				);
				if (Exit.isFailure(exit)) {
					const failure = readExactCauseFailureFn(exit.cause);
					throw Option.isSome(failure) ? failure.value : exit.cause;
				}
				const resource = exit.value;
				if (resource === null) {
					if (!(await rendererRuntime.runPromise(requestEditorLeaveFx))) {
						throw new Error(
							"Native close was canceled because the editor has unsaved changes.",
						);
					}
					await awaitEditorOperationsFn();
					return;
				}
				await awaitEditorOperationsFn();
				exitPresentationRequired = true;
				// Route ownership keeps finalization identical for UI-requested and native close.
				await router.navigate({
					to: "/game/$packageId/action/exit",
					params: {
						packageId: resource.game.serapack.packageId,
					},
					replace: true,
				});
			});
			const removeBeforeCloseReadyFn = lifecycle.onBeforeCloseReadyFn(async () => {
				if (!exitPresentationRequired) return;
				// Visible close retains the completed paint; hidden close can finish without renderer frames.
				await rendererRuntime.runPromise(waitForActionLoadingCompletionFrameFx());
			});

			return () => {
				removeBeforeCloseFn();
				removeBeforeCloseReadyFn();
			};
		}),
);
