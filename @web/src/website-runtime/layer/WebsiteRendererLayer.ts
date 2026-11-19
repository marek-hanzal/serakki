import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createBrowserRendererLifecycleFx } from "~web/website-runtime/fx/createBrowserRendererLifecycleFx";
import { PlatformOverlay } from "~/platform-overlay/service/PlatformOverlay";
import { PlatformOverlayError } from "~/platform-overlay/error/PlatformOverlayError";
import { Effect, Layer } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { PlatformIdentity } from "~/platform-identity/service/PlatformIdentity";
import { BrowserWasmEngineLayer } from "~web/engine-worker/layer/BrowserWasmEngineLayer";
import { GameWorkerTransportFx } from "~/game-worker/context/GameWorkerTransportFx";
import { createBrowserGameWorkerTransportFx } from "~web/game-worker/fx/createBrowserGameWorkerTransportFx";

const writeBrowserDiagnosticFx = (
	record: ApplicationLogRecordSchema.Type | DiagnosticRecordSchema.Type,
) =>
	Effect.sync(() => {
		if (record.level === "warning") console.warn(record);
		else if (record.level === "error" || record.level === "fatal") console.error(record);
	});

/** Every public/demo document installs this browser diagnostics capability in its own renderer. */
export const WebsiteRendererLayer = Layer.mergeAll(
	BrowserWasmEngineLayer,
	Layer.succeed(GameWorkerTransportFx, createBrowserGameWorkerTransportFx),
	Layer.effect(RendererLifecycle, createBrowserRendererLifecycleFx()),
	Layer.succeed(PlatformIdentity, {
		readFx: Effect.succeed({
			type: "absent",
		} as const),
	}),
	Layer.succeed(PlatformOverlay, {
		readFx: Effect.succeed({
			type: "absent",
		} as const),
		openFx: () =>
			Effect.fail(
				new PlatformOverlayError({
					message: "No platform overlay is selected.",
				}),
			),
	}),
	Layer.succeed(ApplicationDiagnostics, {
		writeApplicationLogFx: writeBrowserDiagnosticFx,
		writeDiagnosticRecordFx: writeBrowserDiagnosticFx,
	}),
);
