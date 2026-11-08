import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { match } from "ts-pattern";

/** Creates one empty runtime rooted in the configured explicit start space. */
export const fromConfigFx = Effect.fn("fromConfigFx")(function* () {
	const config = yield* GameConfigFx;
	const time = yield* match(GameTimeSchema.safeParse(config.start.time))
		.with(
			{
				success: true,
			},
			({ data }) => Effect.succeed(data),
		)
		.with(
			{
				success: false,
			},
			({ error }) => Effect.fail(error),
		)
		.exhaustive();

	const runtime: RuntimeSchema.Type = {
		time,
		...(config.music?.defaultPlaylistUid === undefined
			? {}
			: {
					currentPlaylistUid: config.music.defaultPlaylistUid,
				}),
		entrySeen: false,
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: config.start.currentSpaceUid,
		}),
		spaceUidByInstance: {},
		items: [],
		jobs: [],
	};
	return runtime;
});
