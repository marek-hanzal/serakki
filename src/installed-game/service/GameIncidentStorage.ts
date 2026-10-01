import { Context, type Effect } from "effect";
import type { GameIncidentWrite } from "~electron/contract/incident/GameIncidentWrite";

/** Best-effort archive transport for installed-package failed sessions only. */
export interface GameIncidentStorage {
	readonly writeFx: (incident: GameIncidentWrite) => Effect.Effect<void>;
}
export const GameIncidentStorage = Context.Service<GameIncidentStorage>("GameIncidentStorage");
