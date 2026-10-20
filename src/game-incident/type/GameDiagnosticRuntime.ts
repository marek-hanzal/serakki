import { type GameDiagnosticQueueReferenceSchema } from "~/game-incident/schema/GameDiagnosticQueueReferenceSchema";
import { type GameDiagnosticRuntimeItem } from "~/game-incident/type/GameDiagnosticRuntimeItem";
import { type GameDiagnosticRuntimeJob } from "~/game-incident/type/GameDiagnosticRuntimeJob";
import { type GameDiagnosticRuntimeDefaultLine } from "~/game-incident/type/GameDiagnosticRuntimeDefaultLine";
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
