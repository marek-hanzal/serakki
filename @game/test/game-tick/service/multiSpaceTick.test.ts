import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	multiSpaceTestConfig,
	MultiSpaceTestUids as U,
} from "~test/space/support/multiSpaceTestConfig";

it.effect("ages timers and applies explicit ending output outside the presented space", () =>
	Effect.gen(function* () {
		const config = structuredClone(multiSpaceTestConfig);
		const remote = config.spaces.find(({ uid }) => uid === U.room3);
		if (remote === undefined) throw new Error("Remote lifetime fixture lost its Board.");
		remote.board = [
			{
				itemUid: U.temporary,
				x: 1,
				y: 0,
			},
		];
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(
				withTestSpaceEntrancesFn(config, [
					U.room3,
				]),
			),
		});
		const initial = engine.readCheckpointFn();
		const temporary = initial.state.items.find(({ itemUid }) => itemUid === U.temporary);
		if (temporary === undefined) throw new Error("Remote lifetime fixture lost its owner.");
		engine.resultFn(engine.advanceFn(6));
		const { state } = engine.readCheckpointFn();
		expect(state.currentSpace).toBe(initial.state.currentSpace);
		expect(state.items.some(({ id }) => id === temporary.id)).toBe(false);
		expect(
			state.items.some(
				({ itemUid, location }) =>
					itemUid === U.log && location.space === temporary.location.space,
			),
		).toBe(true);
	}),
);
