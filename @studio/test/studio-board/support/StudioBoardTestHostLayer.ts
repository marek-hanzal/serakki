import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { Effect, Layer } from "effect";

/** Host services for a Board owner whose tests assert neither diagnostics nor resource URLs. */
export const StudioBoardTestHostLayer = Layer.mergeAll(
	Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
	Layer.succeed(ApplicationDiagnostics, {
		writeApplicationLogFx: () => Effect.void,
		writeDiagnosticRecordFx: () => Effect.void,
	}),
	Layer.succeed(ProjectResourceUrls, {
		openSessionFx: () =>
			Effect.succeed({
				readUrlFn: () => "test:board",
			}),
	}),
);
