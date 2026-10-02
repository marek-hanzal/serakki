import { Effect, Layer } from "effect";
import type { ApplicationLogRecordSchema } from "~electron/contract/diagnostics/ApplicationLogRecord";
import type { DiagnosticRecord } from "~electron/contract/diagnostics/DiagnosticRecord";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createMemoryEditorLayerFx } from "~/editor-entry/fx/createMemoryEditorLayerFx";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
import type { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { createEditorDemoSeedFx } from "./createEditorDemoSeedFx";

const writeBrowserDiagnosticFx = (record: ApplicationLogRecordSchema.Type | DiagnosticRecord) =>
	Effect.sync(() => {
		if (record.level === "warning") console.warn(record);
		else if (record.level === "error" || record.level === "fatal") console.error(record);
	});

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
	const diagnostics: ApplicationDiagnostics = {
		writeApplicationLogFx: writeBrowserDiagnosticFx,
		writeDiagnosticRecordFx: writeBrowserDiagnosticFx,
		openDirectoryFx: Effect.die("The browser Editor has no diagnostic directory."),
		exportFx: Effect.die("The browser Editor has no native diagnostic export."),
	};
	const clipboard: Clipboard = {
		writeTextFx: (text) =>
			Effect.tryPromise({
				try: () => navigator.clipboard.writeText(text),
				catch: (cause) => cause,
			}),
	};
	yield* Effect.acquireRelease(
		RendererRuntime.installFx(
			layer.pipe(
				Layer.provideMerge(
					Layer.mergeAll(
						Layer.succeed(ApplicationDiagnostics, diagnostics),
						Layer.succeed(Clipboard, clipboard),
					),
				),
			),
		),
		() =>
			RendererRuntime.disposeEffect.pipe(
				Effect.ensuring(Effect.sync(() => RendererAtomRegistry.dispose())),
			),
	);
	yield* RendererRuntime.contextEffect;
	return {
		projectId: project.projectId,
		translator,
	} satisfies createBrowserEditorHostFx.Host;
});
