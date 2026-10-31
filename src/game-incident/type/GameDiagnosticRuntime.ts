import { type GameDiagnosticQueueReferenceSchema } from "~/game-incident/schema/GameDiagnosticQueueReferenceSchema";
import { type GameDiagnosticRuntimeItem } from "~/game-incident/type/GameDiagnosticRuntimeItem";
import { type GameDiagnosticRuntimeJob } from "~/game-incident/type/GameDiagnosticRuntimeJob";
import { type GameDiagnosticRuntimeDefaultProduction } from "~/game-incident/type/GameDiagnosticRuntimeDefaultProduction";
export interface GameDiagnosticRuntime {
	readonly currentSpace: string;
	readonly previousSpace?: string;
	readonly cheats: {
		readonly enabled: boolean;
		readonly everEnabled: boolean;
		readonly speedUpGameplay: boolean;
	};
	readonly items: readonly GameDiagnosticRuntimeItem[];
	readonly jobs: readonly GameDiagnosticRuntimeJob[];
	readonly queue: readonly GameDiagnosticQueueReferenceSchema.Type[];
	readonly defaultProductions: readonly GameDiagnosticRuntimeDefaultProduction[];
}
