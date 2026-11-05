import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";
import { Effect, Layer } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createBrowserClipboardFx } from "~/clipboard/fx/createBrowserClipboardFx";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createMemoryStudioLayerFx } from "~/studio-entry/fx/createMemoryStudioLayerFx";
import { createStudioDemoSeedFx } from "~/studio-demo/fx/createStudioDemoSeedFx";
import { WebsiteRendererLayer } from "~/website-runtime/layer/WebsiteRendererLayer";

export namespace createBrowserStudioHostFx {
	export interface Host {
		readonly projectId: string;
	}
}

/** The dedicated document installs one host before its view; the same Scope retires the view first. */
export const createBrowserStudioHostFx = Effect.fn("createBrowserStudioHostFx")(function* () {
	const seed = yield* createStudioDemoSeedFx();
	const project = seed.projects[0];
	if (project === undefined) return yield* Effect.die("The Studio demo has no project.");
	const layer = yield* createMemoryStudioLayerFx({
		...seed,
		createObjectUrlFn: ({ bytes, type }) =>
			URL.createObjectURL(
				new Blob(
					[
						new Uint8Array(bytes),
					],
					{
						type: readResourceContentTypeFn(type),
					},
				),
			),
		revokeObjectUrlFn: (url) => URL.revokeObjectURL(url),
	});
	yield* RendererRuntime.installFx(
		layer.pipe(
			Layer.provideMerge(
				Layer.mergeAll(
					WebsiteRendererLayer,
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
