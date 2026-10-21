import { Effect, Layer } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createBrowserClipboardFx } from "~/clipboard/fx/createBrowserClipboardFx";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createMemoryStudioLayerFx } from "~/studio-entry/fx/createMemoryStudioLayerFx";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
import type { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { createStudioDemoSeedFx } from "~/studio-demo/fx/createStudioDemoSeedFx";
import { WebsiteRendererLayer } from "~/website-runtime/layer/WebsiteRendererLayer";

export namespace createBrowserStudioHostFx {
	export interface Host {
		readonly projectId: string;
		readonly translator: createTranslatorFn.Translator;
	}
}

/** The dedicated document installs one host before its view; the same Scope retires the view first. */
export const createBrowserStudioHostFx = Effect.fn("createBrowserStudioHostFx")(function* () {
	const { translator } = yield* bootstrapTranslationFx({
		readPreferredLanguagesFn: async () => [
			"en",
		],
	});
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
						type: type === "artwork" || type === "image" ? "image/avif" : "audio/ogg",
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
		translator,
	} satisfies createBrowserStudioHostFx.Host;
});
