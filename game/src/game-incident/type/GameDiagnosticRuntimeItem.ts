import type { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";
import { type DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { type GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export interface GameDiagnosticRuntimeItem {
	readonly item: GameDiagnosticItemReferenceSchema.Type;
	readonly schedule?: ScheduleStateSchema.Type;
	readonly location: DiagnosticValueSchema.Type;
}
