import { Effect, Layer } from "effect";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorLayer } from "~/authoring-session/layer/EditorLayer";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createBrowserClipboardFx } from "~/clipboard/fx/createBrowserClipboardFx";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { createHttpEditorProjectHostFx } from "~/project-authoring/fx/createHttpEditorProjectHostFx";
import { createHttpProjectRepositoryFx } from "~/project-authoring/fx/createHttpProjectRepositoryFx";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";

const writeStudioDiagnosticFx = (
	record: ApplicationLogRecordSchema.Type | DiagnosticRecordSchema.Type,
) =>
	Effect.sync(() => {
		if (record.level === "warning") console.warn(record);
		else if (record.level === "error" || record.level === "fatal") console.error(record);
		else console.debug(record);
	});

/** One document borrows persistent HTTP authoring; its Board and drafts stay in the installed Editor owner. */
export const createStudioHostFx = Effect.fn("createStudioHostFx")(function* (
	fetchFn: typeof fetch,
) {
	const { translator } = yield* bootstrapTranslationFx({
		readPreferredLanguagesFn: async () => navigator.languages,
	});
	const dataLayer = Layer.mergeAll(
		Layer.effect(Clipboard, createBrowserClipboardFx),
		Layer.succeed(ApplicationDiagnostics, {
			writeApplicationLogFx: writeStudioDiagnosticFx,
			writeDiagnosticRecordFx: writeStudioDiagnosticFx,
		}),
		Layer.succeed(
			TickClockFx,
			Effect.sync(() => performance.now()),
		),
		Layer.effect(
			ProjectResourceUrls,
			Effect.flatMap(BackendConnection, createHttpProjectResourceUrlsFx),
		),
	).pipe(
		Layer.provideMerge(
			Layer.effect(
				BackendConnection,
				createBackendConnectionFx({
					baseUrl: import.meta.env.VITE_SERAKKI_API_URL,
					fetchFn,
				}).pipe(Effect.orDie),
			),
		),
	);
	const hostLayer = Layer.mergeAll(
		Layer.effect(ProjectRepository, createHttpProjectRepositoryFx),
		Layer.effect(EditorProjectHost, createHttpEditorProjectHostFx),
	).pipe(Layer.provideMerge(EditorLayer), Layer.provideMerge(dataLayer));
	yield* Effect.acquireRelease(RendererRuntime.installFx(hostLayer), () =>
		RendererRuntime.disposeEffect.pipe(
			Effect.ensuring(Effect.sync(() => RendererAtomRegistry.dispose())),
		),
	);
	yield* RendererRuntime.contextEffect;
	return translator;
});
