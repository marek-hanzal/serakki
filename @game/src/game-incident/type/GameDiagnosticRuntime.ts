import type { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";
import { type DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { type GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
import { type IdSchema } from "~/game-value/schema/IdSchema";
import { type RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

interface Item {
	readonly item: GameDiagnosticItemReferenceSchema.Type;
	readonly schedule?: ScheduleStateSchema.Type;
	readonly location: DiagnosticValueSchema.Type;
}

interface Job {
	readonly jobId: RuntimeIdSchema.Type;
	readonly productionUid: IdSchema.Type;
	readonly owner: GameDiagnosticItemReferenceSchema.Type;
	readonly durationMs: number;
	readonly remainingMs: number;
}

export interface GameDiagnosticRuntime {
	readonly currentSpace: number;
	readonly previousSpace?: number;
	readonly cheats: {
		readonly everEnabled: boolean;
		readonly speedUpGameplay: boolean;
	};
	readonly items: readonly Item[];
	readonly jobs: readonly Job[];
}
