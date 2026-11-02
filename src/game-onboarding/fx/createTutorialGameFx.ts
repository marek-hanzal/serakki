import { bindGameWorkerHostFx } from "~/playable-game/fx/bindGameWorkerHostFx";
import { Effect } from "effect";
import { TutorialConfig } from "~/game-onboarding/constant/TutorialConfig";
import { TutorialMedia } from "~/game-onboarding/constant/TutorialMedia";
import type { TutorialSpaceUid } from "~/game-onboarding/type/TutorialSpaceUid";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import type { StartSchema } from "~/game-start/schema/StartSchema";

/** Every example owns a disposable, save-less engine session; it never acquires the installed singleton. */
export const createTutorialGameFx = Effect.fn("createTutorialGameFx")(function* (
	spaceUid: TutorialSpaceUid,
) {
	const start = {
		time: 720,
		currentSpaceUid: spaceUid,
		initialSpaceUids:
			spaceUid === "portal-camp-example"
				? [
						spaceUid,
						"portal-woodland-example",
					]
				: [
						spaceUid,
					],
	} satisfies StartSchema.Type;
	const config = prepareGameConfigFn({
		...TutorialConfig,
		start,
	});
	const session = yield* createGameWorkerClientFx({
		sessionId: crypto.randomUUID(),
		open: {
			contentKey: `tutorial:${spaceUid}`,
			config: serializeGameConfigFn(config),
			initial: {
				kind: "new",
				simpleMode: false,
			},
			simulation: {
				mode: "automatic",
				speedUpMultiplier: 1,
				enableCheats: false,
			},
			persistence: {
				kind: "none",
			},
		},
	});
	const retireHostFx = yield* bindGameWorkerHostFx(session);
	const disposeFx = retireHostFx.pipe(
		Effect.andThen(Effect.tryPromise(() => session.closeFn("discard"))),
	);
	const media: Readonly<Record<string, string>> = TutorialMedia;
	const playable = {
		...session,
		disposeFx,
		disposeWithoutSaveFx: disposeFx,
		flushSaveFx: Effect.void,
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
