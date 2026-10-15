import type { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import type {
	GameDiagnosticItemReferenceSchema,
	GameDiagnosticJobReferenceSchema,
	GameDiagnosticQueueReferenceSchema,
} from "~/game-incident/schema/GameDiagnosticReferenceSchema";

export interface GameDiagnosticRuntimeItem {
	readonly item: GameDiagnosticItemReferenceSchema.Type;
	readonly remainingUnits?: number;
	readonly remainingDurationMs?: number;
	readonly location: DiagnosticValueSchema.Type;
}

export interface GameDiagnosticRuntimeJob extends GameDiagnosticJobReferenceSchema.Type {
	readonly durationMs: number;
	readonly remainingMs: number;
}

export interface GameDiagnosticRuntimeDefaultLine {
	readonly owner: GameDiagnosticItemReferenceSchema.Type;
	readonly lineUid: string | null;
}

export interface GameDiagnosticRuntime {
	readonly currentSpace: number;
	readonly previousSpace?: number;
	readonly cheats: {
		readonly enabled: boolean;
		readonly everEnabled: boolean;
		readonly speedUpGameplay: boolean;
	};
	readonly items: readonly GameDiagnosticRuntimeItem[];
	readonly jobs: readonly GameDiagnosticRuntimeJob[];
	readonly queue: readonly GameDiagnosticQueueReferenceSchema.Type[];
	readonly defaultLines: readonly GameDiagnosticRuntimeDefaultLine[];
}
