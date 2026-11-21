import { GameClock } from "~/game-time/constant/GameClock";
import { Effect } from "effect";
import { TutorialConfig } from "~/game-onboarding/constant/TutorialConfig";
import { TutorialMedia } from "~/game-onboarding/constant/TutorialMedia";
import { TutorialUid } from "~/game-onboarding/constant/TutorialUid";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TutorialSpaceUid } from "~/game-onboarding/type/TutorialSpaceUid";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createExampleGameFx } from "~/playable-game/fx/createExampleGameFx";
import type { StartSchema } from "~/game-start/schema/StartSchema";

/** Each tutorial space opens its own example session over the bundled tutorial config and media. */
export const createTutorialGameFx = Effect.fn("createTutorialGameFx")(function* (
	spaceUid: TutorialSpaceUid,
) {
	const start = {
		timeOfDayMs: 12 * GameClock.HourMs,
		currentSpaceUid: spaceUid,
		initialSpaceUids:
			spaceUid === TutorialUid.space.portalCamp
				? [
						spaceUid,
						TutorialUid.space.portalWoodland,
					]
				: [
						spaceUid,
					],
	} satisfies StartSchema.Type;
	const media = new Map<IdSchema.Type, string>(
		TutorialMedia.map(({ uid, url }) => [
			uid,
			url,
		]),
	);
	return yield* createExampleGameFx({
		config: prepareGameConfigFn({
			...TutorialConfig,
			start,
		}),
		simpleMode: false,
		resources: TutorialMedia.map(({ uid, type }) => ({
			uid,
			type,
		})),
		getResourceUrlFn: (uid) => {
			const url = media.get(uid);
			if (url === undefined) throw new Error(`Tutorial resource ${uid} is unavailable.`);
			return url;
		},
	});
});
