import type { RegisteredRouter } from "@tanstack/react-router";
import { Effect, Scope } from "effect";
import { ElectronRendererLayer } from "~studio/renderer/layer/ElectronRendererLayer";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { bootstrapRendererFx } from "~studio/renderer/fx/bootstrapRendererFx";
import { createDocumentRouteSessionFx } from "~studio/routing/fx/createDocumentRouteSessionFx";
import type { RootContext } from "~/routing/context/RootContext";

/** Native admission is selected by Electron, never by a URL choosing filesystem capabilities. */
export const activateDesktopDocumentFx = Effect.fn("activateDesktopDocumentFx")(function* ({
	context,
	router,
}: {
	readonly context: RootContext;
	readonly router: RegisteredRouter;
}) {
	const native = window.serakkiStudio;
	if (native === undefined)
		return yield* Effect.die(new Error("The desktop branch requires Electron."));
	if (RendererRuntime.isInstalledFn())
		return {
			rendererRuntime: router.options.context.rendererRuntime,
		};
	yield* RendererRuntime.installFx(ElectronRendererLayer);
	const rendererRuntime = yield* createDocumentRouteSessionFx({
		context,
		router,
		retireCommandsFx: RendererRuntime.retireCommandsFx,
	}).pipe(Effect.provideService(Scope.Scope, context.documentScope));
	yield* Effect.promise((signal) =>
		RendererRuntime.runPromise(
			bootstrapRendererFx(router, native.lifecycle).pipe(
				Effect.provideService(Scope.Scope, context.documentScope),
			),
			{
				signal,
			},
		),
	);
	return {
		rendererRuntime,
	};
});
