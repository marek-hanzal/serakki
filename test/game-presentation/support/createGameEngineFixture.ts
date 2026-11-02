import { Effect } from "effect";
import { vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createGameWorkerClientFixture } from "./createGameWorkerClientFixture";

export const createGameEngineFixture = (
	config: GameConfig = prepareGameConfigFn(testGameDirectoryConfig),
) => {
	const fixture = createGameWorkerClientFixture({
		itemUid: config.itemById.values().next().value?.uid ?? "item",
	});
	const presentation = Effect.runSync(createGamePresentationFx());
	const game = {
		...fixture.client,
		config,
		resources: [],
		getResourceUrlFn: (uid: string) => uid,
		presentation,
		reportCriticalFailureFn: vi.fn(),
		disposeFx: presentation.retireFx,
		disposeWithoutSaveFx: presentation.retireFx,
		flushSaveFx: Effect.void,
	} satisfies GameEngine;
	return {
		...fixture,
		game,
	};
};
