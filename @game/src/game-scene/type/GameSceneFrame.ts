import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

/** One applied Worker publication pins Board, clock and cosmetic facts for the visible scene. */
export interface GameSceneFrame {
	readonly publicationId: number;
	readonly throughSequence: number;
	readonly simulationStep: number;
	readonly timeOfDayMs: GameTimeSchema.Type;
	readonly presentation: "continue" | "reset";
	readonly board: GameViewSchema.Board;
	readonly hints: readonly GameViewSchema.Hint[];
}
