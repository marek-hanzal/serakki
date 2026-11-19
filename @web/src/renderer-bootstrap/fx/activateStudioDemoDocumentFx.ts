import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect, Scope } from "effect";
import type { AnyRouter } from "@tanstack/react-router";
import type { RootContext } from "~/application-shell/context/RootContext";
import { createBrowserStudioHostFx } from "~web/studio-demo/fx/createBrowserStudioHostFx";
import { createDocumentRouteSessionFx } from "~studio/application-shell/fx/createDocumentRouteSessionFx";
/** The isolated memory-router document acquires its Studio host and producer scope exactly once. */
export const activateStudioDemoDocumentFx = Effect.fn("activateStudioDemoDocumentFx")(function* ({
	context,
	router,
}: {
	readonly context: RootContext;
	readonly router: AnyRouter;
}) {
	const host = yield* createBrowserStudioHostFx().pipe(
		Effect.provideService(Scope.Scope, context.documentScope),
	);
	const rendererRuntime = yield* createDocumentRouteSessionFx({
		context,
		router,
		retireCommandsFx: RendererRuntime.retireCommandsFx,
	}).pipe(Effect.provideService(Scope.Scope, context.documentScope));
	const stopCameraWheelFn = (event: WheelEvent) => {
		if (
			event.target instanceof Element &&
			event.target.closest('[data-ui="BoardSurface"]') !== null
		)
			event.stopPropagation();
	};
	yield* Effect.acquireRelease(
		Effect.sync(() => {
			document.addEventListener("wheel", stopCameraWheelFn, {
				capture: true,
				passive: true,
			});
		}),
		() =>
			Effect.sync(() =>
				document.removeEventListener("wheel", stopCameraWheelFn, {
					capture: true,
				}),
			),
	).pipe(Effect.provideService(Scope.Scope, context.documentScope));
	return {
		demoProjectId: host.projectId,
		rendererRuntime,
	};
});
