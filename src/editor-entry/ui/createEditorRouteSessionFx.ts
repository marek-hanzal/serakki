import type { AnyRoute, AnyRouter } from "@tanstack/react-router";
import { Effect, Exit, Cause, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import type { RootContext } from "~/application-shell/context/RootContext";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";

export namespace createEditorRouteSessionFx {
	export interface Props {
		readonly context: RootContext;
		readonly router: AnyRouter;
		readonly projectRoute?: AnyRoute;
		readonly retireCommandsFx?: Effect.Effect<void>;
	}
}

/** Borrows the document host; caller Scope retires route execution and settles its exact Board. */
export const createEditorRouteSessionFx = Effect.fn("createEditorRouteSessionFx")(function* ({
	context,
	router,
	projectRoute,
	retireCommandsFx = Effect.void,
}: createEditorRouteSessionFx.Props) {
	const owner = yield* Effect.promise(() =>
		context.rendererRuntime.runPromise(
			Effect.gen(function* () {
				const registry = yield* AtomRegistry.AtomRegistry;
				if (registry !== RendererAtomRegistry)
					return yield* Effect.die(
						new Error("Editor entry must use the document's renderer Atom registry."),
					);
				yield* ProjectRepository;
				yield* ProjectWriteAdmission;
				yield* EditorUnsavedChanges;
				yield* ProjectResourceUrls;
				return yield* EditorBoardGameResource;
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
			if (controller.signal.aborted) throw new Error("Editor route session has closed.");
			return context.rendererRuntime.runSync(effect);
		},
		runPromise: (effect, options) =>
			controller.signal.aborted
				? Promise.reject(new Error("Editor route session has closed."))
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
						Exit.failCause(Cause.die(new Error("Editor route session has closed."))),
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
	if (projectRoute !== undefined) {
		const onEnterFn = projectRoute.options.onEnter;
		const onStayFn = projectRoute.options.onStay;
		const onLeaveFn = projectRoute.options.onLeave;
		projectRoute.update({
			onEnter: (match) => {
				if (!controller.signal.aborted) onEnterFn?.(match);
			},
			onStay: (match) => {
				if (!controller.signal.aborted) onStayFn?.(match);
			},
			onLeave: (match) => {
				if (!controller.signal.aborted) onLeaveFn?.(match);
			},
		});
	}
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
