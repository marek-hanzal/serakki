import { Effect } from "effect";
import { vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createGameWorkerClientFixture } from "./createGameWorkerClientFixture";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export const createGameEngineFixture = (
	config: GameConfig = prepareGameConfigFn(testGameDirectoryConfig),
) => {
	const item = config.itemById.values().next().value;
	const fixture = createGameWorkerClientFixture(
		item === undefined
			? {}
			: {
					itemUid: item.uid,
					materialUid: item.artwork.materialUid,
				},
	);
	const presentation = Effect.runSync(createGamePresentationFx());
	const game = {
		...fixture.client,
		config,
		resources: [],
		getResourceUrlFn: (uid: IdSchema.Type) => String(uid),
		presentation,
		reportCriticalFailureFn: vi.fn(),
		disposeFx: presentation.retireFx,
		disposeWithoutSaveFx: presentation.retireFx,
	} satisfies GameEngine;
	return {
		...fixture,
		game,
	};
};
