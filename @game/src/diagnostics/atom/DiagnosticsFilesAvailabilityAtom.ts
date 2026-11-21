import { Effect } from "effect";
import { DiagnosticsFiles } from "~/diagnostics/service/DiagnosticsFiles";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";

export const DiagnosticsFilesAvailabilityAtom = RendererCommandRuntime.atom(
	Effect.map(DiagnosticsFiles, (files) => ({
		canOpen: files.openDirectoryFx !== undefined,
		canExport: files.exportFx !== undefined,
	})),
);
