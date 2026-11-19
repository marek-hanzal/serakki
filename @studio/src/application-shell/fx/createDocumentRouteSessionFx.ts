import type { AnyRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import type { RootContext } from "~studio/application-shell/context/RootContext";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";

export namespace createDocumentRouteSessionFx {
	export interface Props {
		readonly context: Pick<RootContext, "rendererRuntime">;
		readonly router: AnyRouter;
		readonly retireCommandsFx?: Effect.Effect<void>;
	}
}

/** Borrows the document host; caller Scope retires route execution and settles its exact Board. */
export const createDocumentRouteSessionFx = Effect.fn("createDocumentRouteSessionFx")(function* ({
	context,
	router,
	retireCommandsFx = Effect.void,
}: createDocumentRouteSessionFx.Props) {
	const owner = yield* Effect.promise(() =>
		context.rendererRuntime.runPromise(
			Effect.gen(function* () {
				const registry = yield* AtomRegistry.AtomRegistry;
				if (registry !== RendererAtomRegistry)
					return yield* Effect.die(
						new Error(
							"Document routes must use the document's renderer Atom registry.",
						),
					);
				yield* ProjectRepository;
				yield* ProjectWriteAdmission;
				yield* StudioUnsavedChanges;
				yield* ProjectResourceUrls;
				return yield* StudioBoardGameResource;
			}),
		),
	);
	const controller = new AbortController();
	const pending = new Set<Promise<unknown>>();
	const trackFn = <Value>(promise: Promise<Value>) => {
		pending.add(promise);
		void promise.then(
			() => pending.delete(promise),
			() => pending.delete(promise),
		);
		return promise;
	};
	const execution: RootContext["rendererRuntime"] = {
		runSync: (effect) => {
			if (controller.signal.aborted) throw new Error("Document route session has closed.");
			return context.rendererRuntime.runSync(effect);
		},
		runPromise: (effect, options) =>
			controller.signal.aborted
				? Promise.reject(new Error("Document route session has closed."))
				: trackFn(
						context.rendererRuntime.runPromise(effect, {
							...options,
							signal:
								options?.signal === undefined
									? controller.signal
									: AbortSignal.any([
											controller.signal,
											options.signal,
										]),
						}),
					),
		runPromiseExit: (effect, options) =>
			controller.signal.aborted
				? Promise.resolve(
						Exit.failCause(Cause.die(new Error("Document route session has closed."))),
					)
				: trackFn(
						context.rendererRuntime.runPromiseExit(effect, {
							...options,
							signal:
								options?.signal === undefined
									? controller.signal
									: AbortSignal.any([
											controller.signal,
											options.signal,
										]),
						}),
					),
	};
	router.update({
		context: {
			...router.options.context,
			rendererRuntime: execution,
		},
	});
	yield* Effect.addFinalizer(() =>
		Effect.gen(function* () {
			// React's Transitioner scheduler may await a commit effect after this view unmounts.
			// Retire it before aborting loaders so cancellation can settle the router's own transaction.
			router.startTransition = async (updateFn) => {
				updateFn();
				return false;
			};
			// Transitioner has no unmount settlement for an acknowledgement already handed to Matches.
			// Clear its exact typed owner before settling, matching TanStack's settleOwner protocol.
			const acknowledgement = router._rendered;
			const settleFn = acknowledgement?.[1];
			if (acknowledgement !== undefined) acknowledgement.length = 0;
			settleFn?.(false);
			controller.abort();
			router.clearCache();
			yield* Effect.promise(() =>
				Promise.allSettled([
					...pending,
				]),
			);
			yield* retireCommandsFx.pipe(
				Effect.ensuring(
					owner.releaseCurrentFx.pipe(
						Effect.catchCause((cause) => {
							const failure = readExactCauseFailureFn(cause);
							// This Scope edge promotes an isolated rejection; every other Cause remains intact as the defect payload.
							return Effect.die(Option.isSome(failure) ? failure.value : cause);
						}),
					),
				),
			);
		}),
	);
	return execution;
});
