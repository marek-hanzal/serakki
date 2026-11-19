import type { Effect } from "effect";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";

export interface StudioDiagnosticLog
	extends Pick<
		DiagnosticLog,
		"writeFx" | "writeApplicationFx" | "snapshotFx" | "openDirectoryFx" | "closeFx"
	> {
	readonly writeMcpFx: (
		record: createMcpDiagnosticHandlerFx.Record,
	) => Effect.Effect<void, unknown>;
}
