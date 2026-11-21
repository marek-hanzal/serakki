import { Context } from "effect";
import type { DiagnosticLog } from "~/diagnostics/service/DiagnosticLog";

/** Server delivery preserves renderer diagnostic records in the main-process log. */
export interface DiagnosticDelivery {
	readonly diagnostics: Pick<DiagnosticLog, "writeFx" | "writeApplicationFx">;
}
export const DiagnosticDelivery = Context.Service<DiagnosticDelivery>("DiagnosticDelivery");
