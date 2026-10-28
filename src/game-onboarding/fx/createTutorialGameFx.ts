import { Effect } from "effect";
import { TutorialConfig } from "~/game-onboarding/constant/TutorialConfig";
import { TutorialMedia } from "~/game-onboarding/constant/TutorialMedia";
import type { TutorialTemplateUid } from "~/game-onboarding/type/TutorialTemplateUid";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import type { StartSchema } from "~/game-start/schema/StartSchema";

/** Every example owns a disposable, save-less engine session; it never acquires the installed singleton. */
export const createTutorialGameFx = Effect.fn("createTutorialGameFx")(function* (
	templateUid: TutorialTemplateUid,
) {
	const start = {
		time: 720,
		currentSpace: 0,
		spaces:
			templateUid === "portal-camp-example"
				? [
						{
							space: 0,
							templateUid,
						},
						{
							space: 1,
							templateUid: "portal-woodland-example",
						},
					]
				: [
						{
							space: 0,
							templateUid,
						},
					],
	} satisfies StartSchema.Type;
	const config = prepareGameConfigFn({
		...TutorialConfig,
		start,
	});
	const session = yield* Effect.acquireRelease(
		createGameSessionFx({
			config,
		}),
		(created) => created.disposeWithoutSaveFx.pipe(Effect.orDie),
	);
	yield* session.runFx(startFx());
	const media: Readonly<Record<string, string>> = TutorialMedia;
	const playable = {
		...session,
		config,
		resources: Object.keys(media).map((uid) => ({
			uid,
			type: "artwork" as const,
		})),
		getResourceUrlFn: (uid: string) => {
			const url = media[uid];
			if (url === undefined) throw new Error(`Tutorial artwork ${uid} is unavailable.`);
			return url;
		},
	} satisfies PlayableGame;
	const resource = yield* createGameEngineResourceFx(playable);
	yield* Effect.addFinalizer(() => resource.game.presentation.retireFx);
	return resource;
});
