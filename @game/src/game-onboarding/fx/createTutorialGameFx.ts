import { bindGameWorkerHostFx } from "~/playable-game/fx/bindGameWorkerHostFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Effect } from "effect";
import { TutorialConfig } from "~/game-onboarding/constant/TutorialConfig";
import { TutorialMedia } from "~/game-onboarding/constant/TutorialMedia";
import { TutorialUid } from "~/game-onboarding/constant/TutorialUid";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TutorialSpaceUid } from "~/game-onboarding/type/TutorialSpaceUid";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { serializeCompiledGameConfigFn } from "~/game-config/fn/serializeCompiledGameConfigFn";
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
			spaceUid === TutorialUid.space.portalCamp
				? [
						spaceUid,
						TutorialUid.space.portalWoodland,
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
		sessionId: yield* yield* RuntimeIdentityFx,
		open: {
			config: serializeCompiledGameConfigFn(config),
			initial: {
				kind: "new",
			},
			preferences: {
				simpleMode: false,
				cheats: false,
			},
			simulation: {
				mode: "automatic",
				speedUpMultiplier: 1,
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
	const media = new Map<IdSchema.Type, string>(
		TutorialMedia.map(({ uid, url }) => [
			uid,
			url,
		]),
	);
	const playable = {
		...session,
		disposeFx,
		disposeWithoutSaveFx: disposeFx,
		config,
		resources: TutorialMedia.map(({ uid, type }) => ({
			uid,
			type,
		})),
		getResourceUrlFn: (uid: IdSchema.Type) => {
			const url = media.get(uid);
			if (url === undefined) throw new Error(`Tutorial resource ${uid} is unavailable.`);
			return url;
		},
	} satisfies PlayableGame;
	const resource = yield* createGameEngineResourceFx(playable);
	yield* Effect.addFinalizer(() => resource.game.presentation.retireFx);
	return resource;
});
