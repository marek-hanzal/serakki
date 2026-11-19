import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";
import { Effect, Layer } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createBrowserClipboardFx } from "~web/clipboard/fx/createBrowserClipboardFx";
import { Clipboard } from "~studio/clipboard/service/Clipboard";
import { createMemoryStudioLayerFx } from "~studio/studio-entry/fx/createMemoryStudioLayerFx";
import { createStudioDemoSeedFx } from "~web/studio-demo/fx/createStudioDemoSeedFx";
import { WebsiteRendererLayer } from "~web/website-runtime/layer/WebsiteRendererLayer";

export namespace createBrowserStudioHostFx {
	export interface Host {
		readonly projectId: string;
	}
}

/** The dedicated document installs one host before its view; the same Scope retires the view first. */
export const createBrowserStudioHostFx = Effect.fn("createBrowserStudioHostFx")(function* () {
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
	return {
		projectId: project.projectId,
	} satisfies createBrowserStudioHostFx.Host;
});
