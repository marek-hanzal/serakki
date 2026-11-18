import { Context, type Effect } from "effect";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";

/** Best-effort archive transport for installed-package failed sessions only. */
export interface GameIncidentStorage {
	readonly writeFx: (incident: GameIncidentWriteSchema.Type) => Effect.Effect<void>;
}
export const GameIncidentStorage = Context.Service<GameIncidentStorage>("GameIncidentStorage");
