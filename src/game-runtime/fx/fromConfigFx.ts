import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Creates one empty runtime rooted in the configured explicit start space. */
export const fromConfigFx = Effect.fn("fromConfigFx")(function* () {
	const config = yield* GameConfigFx;

	const runtime: RuntimeSchema.Type = {
		time: config.start.time,
		entrySeen: false,
		simpleMode: false,
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: config.start.currentSpaceUid,
		}),
		spaceUidByInstance: {},
		items: [],
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {},
	};
	return runtime;
});
