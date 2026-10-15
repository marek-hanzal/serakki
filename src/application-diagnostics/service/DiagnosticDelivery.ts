import { Context, type Effect } from "effect";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";

/** Server delivery preserves diagnostic records and the incident's opaque save body. */
export interface DiagnosticDelivery {
	readonly diagnostics: Pick<DiagnosticLog, "writeFx" | "writeApplicationFx">;
	readonly writeIncidentFx: (
		incident: GameIncidentWriteSchema.Type,
	) => Effect.Effect<void, unknown>;
}
export const DiagnosticDelivery = Context.Service<DiagnosticDelivery>("DiagnosticDelivery");
