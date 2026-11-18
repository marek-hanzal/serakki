import { Effect, Scope } from "effect";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { bootstrapRendererFx } from "~/renderer-bootstrap/fx/bootstrapRendererFx";
import { createDocumentRouteSessionFx } from "~/application-shell/fx/createDocumentRouteSessionFx";
import type { SerakkiRouter } from "~/application-shell/type/SerakkiRouter";
import type { RootContext } from "~/application-shell/context/RootContext";

/** Native admission is selected by Electron, never by a URL choosing filesystem capabilities. */
export const activateDesktopDocumentFx = Effect.fn("activateDesktopDocumentFx")(function* ({
	context,
	router,
}: {
	readonly context: RootContext;
	readonly router: SerakkiRouter;
}) {
	const native = window.serakki;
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
