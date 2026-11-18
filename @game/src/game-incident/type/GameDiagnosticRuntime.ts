import { type GameDiagnosticRuntimeItem } from "~/game-incident/type/GameDiagnosticRuntimeItem";
import { type GameDiagnosticRuntimeJob } from "~/game-incident/type/GameDiagnosticRuntimeJob";
export interface GameDiagnosticRuntime {
	readonly currentSpace: number;
	readonly previousSpace?: number;
	readonly cheats: {
		readonly everEnabled: boolean;
		readonly speedUpGameplay: boolean;
	};
	readonly items: readonly GameDiagnosticRuntimeItem[];
	readonly jobs: readonly GameDiagnosticRuntimeJob[];
}
