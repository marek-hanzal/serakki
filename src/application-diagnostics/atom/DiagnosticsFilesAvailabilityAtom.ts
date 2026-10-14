import { Effect } from "effect";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

export const DiagnosticsFilesAvailabilityAtom = RendererCommandRuntime.atom(
	Effect.map(DiagnosticsFiles, (files) => ({
		canOpen: files.openDirectoryFx !== undefined,
		canExport: files.exportFx !== undefined,
	})),
);
