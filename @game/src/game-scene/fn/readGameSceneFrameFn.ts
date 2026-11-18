import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";

export const readGameSceneFrameFn = (frame: GameWorkerClient.View): GameSceneFrame | null =>
	frame.view.board === null
		? null
		: {
				publicationId: frame.publicationId,
				throughSequence: frame.throughSequence,
				simulationStep: frame.simulationStep,
				worldTime: frame.session.worldTime,
				presentation: frame.presentation,
				board: frame.view.board,
				hints: frame.view.hints,
			};
