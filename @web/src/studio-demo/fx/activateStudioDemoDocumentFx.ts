import type { AnyRouter } from "@tanstack/react-router";
import { Effect, Layer, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";
import { createDocumentRouteSessionFx } from "~studio/application-shell/fx/createDocumentRouteSessionFx";
import { Clipboard } from "~studio/clipboard/service/Clipboard";
import type { RootContext } from "~/application-shell/context/RootContext";
import { createBrowserClipboardFx } from "~web/clipboard/fx/createBrowserClipboardFx";
import { createMemoryStudioLayerFx } from "~web/studio-demo/fx/createMemoryStudioLayerFx";
import { createStudioDemoSeedFx } from "~web/studio-demo/fx/createStudioDemoSeedFx";
import type { StudioDemoActivation } from "~web/studio-demo/type/StudioDemoActivation";
import { WebsiteRendererLayer } from "~web/website-runtime/layer/WebsiteRendererLayer";

/**
 * The isolated memory-router document installs its Studio host before its view and acquires both exactly once;
 * the document Scope retires the view first.
 */
export const activateStudioDemoDocumentFx = Effect.fn("activateStudioDemoDocumentFx")(
	({
		context,
		router,
	}: {
		readonly context: RootContext<StudioDemoActivation>;
		readonly router: AnyRouter;
	}) =>
		Effect.gen(function* () {
			const hostContext = yield* Layer.build(WebsiteRendererLayer);
			const seed = yield* createStudioDemoSeedFx().pipe(Effect.provideContext(hostContext));
			const project = seed.projects[0];
			if (project === undefined) return yield* Effect.die("The Studio demo has no project.");
			const layer = yield* createMemoryStudioLayerFx({
				...seed,
				createObjectUrlFn: ({ bytes, type }) =>
					URL.createObjectURL(
						new Blob(
							[
								bytes,
							],
							{
								type: readResourceContentTypeFn(type),
							},
						),
					),
				revokeObjectUrlFn: (url) => URL.revokeObjectURL(url),
			}).pipe(Effect.provideContext(hostContext));
			yield* RendererRuntime.installFx(
				layer.pipe(
					Layer.provideMerge(
						Layer.mergeAll(
							Layer.succeedContext(hostContext),
							Layer.effect(Clipboard, createBrowserClipboardFx),
						),
					),
				),
			);
			yield* RendererRuntime.contextEffect;
			const rendererRuntime = yield* createDocumentRouteSessionFx({
				context,
				router,
				retireCommandsFx: RendererRuntime.retireCommandsFx,
			});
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
			);
			return {
				demoProjectId: project.projectId,
				rendererRuntime,
			} satisfies StudioDemoActivation;
		}).pipe(Effect.provideService(Scope.Scope, context.documentScope)),
);
