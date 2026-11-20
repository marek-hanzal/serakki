import type { EngineWorkerContextSchema } from "~/engine-worker/schema/EngineWorkerContextSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

/**
 * The last delivered Board the engine may diff a publication against. Only a
 * Board of the current epoch with pending Board facts qualifies; otherwise the
 * engine publishes without Board facts.
 */
export const readPreviousBoardWitnessFn = (
	context: Pick<EngineWorkerContextSchema.Type, "hasBoardFacts" | "boardEpoch">,
	board: GameViewSchema.Board | null,
) => {
	if (!context.hasBoardFacts || board === null || board.boardEpoch !== context.boardEpoch)
		return null;
	return {
		boardEpoch: board.boardEpoch,
		space: board.space,
		actors: board.actors.map(({ id, itemUid, materialUid }) => [
			id,
			itemUid,
			materialUid,
		]),
	};
};
