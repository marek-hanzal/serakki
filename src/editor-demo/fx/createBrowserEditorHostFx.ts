import { Effect, Layer } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createBrowserClipboardFx } from "~/clipboard/fx/createBrowserClipboardFx";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createMemoryEditorLayerFx } from "~/editor-entry/fx/createMemoryEditorLayerFx";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
import type { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { createEditorDemoSeedFx } from "~/editor-demo/fx/createEditorDemoSeedFx";
import { WebsiteRendererLayer } from "~/website-runtime/layer/WebsiteRendererLayer";

export namespace createBrowserEditorHostFx {
	export interface Host {
		readonly projectId: string;
		readonly translator: createTranslatorFn.Translator;
	}
}

/** The dedicated document installs one host before its view; the same Scope retires the view first. */
export const createBrowserEditorHostFx = Effect.fn("createBrowserEditorHostFx")(function* () {
	const { translator } = yield* bootstrapTranslationFx({
		readPreferredLanguagesFn: async () => [
			"en",
		],
	});
	const seed = yield* createEditorDemoSeedFx();
	const project = seed.projects[0];
	if (project === undefined) return yield* Effect.die("The Editor demo has no project.");
	const layer = yield* createMemoryEditorLayerFx({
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
	} satisfies createBrowserEditorHostFx.Host;
});
