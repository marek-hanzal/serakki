import { Effect } from "effect";
import { recoverExactCauseFailureFx } from "~/effect-cause/fx/recoverExactCauseFailureFx";
import { BackendConnection } from "~/client/service/BackendConnection";
import { gamesReleaseFn } from "~/game-catalog/serverfn/gamesReleaseFn";
import { tutorialReadFn } from "~/game-onboarding/serverfn/tutorialReadFn";
import type { TutorialPage } from "~/game-onboarding/type/TutorialPage";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createExampleGameFx } from "~/playable-game/fx/createExampleGameFx";
import type { StartSchema } from "~/game-start/schema/StartSchema";

/**
 * Each practice example reads the bundled tutorial pack for its own Scope, checks its bound Spaces
 * and opens a save-less session that starts in exactly those Spaces. It returns the first bound
 * Space, which frames the Board.
 */
export const createTutorialGameFx = Effect.fn("createTutorialGameFx")(function* ({
	spaceUids,
}: TutorialPage.Example) {
	const connection = yield* BackendConnection;
	yield* connection.readyFx;
	const pack = yield* Effect.acquireRelease(
		Effect.tryPromise({
			try: (signal) =>
				tutorialReadFn({
					fetch: connection.fetchFn,
					signal,
				}),
			catch: (cause) => cause,
		}),
		({ resourceSessionId }) =>
			Effect.tryPromise(() =>
				gamesReleaseFn({
					fetch: connection.fetchFn,
					data: {
						sessionIds: [
							resourceSessionId,
						],
					},
				}),
			).pipe(
				Effect.catchCause((cause) =>
					recoverExactCauseFailureFx(cause, () =>
						Effect.logWarning("Tutorial resource session release failed.", cause),
					),
				),
			),
	);
	const parsed = yield* Effect.try({
		try: () => GameConfigSchema.parse(pack.config),
		catch: (cause) => cause,
	});
	const [currentSpaceUid] = spaceUids;
	const start = {
		timeOfDayMs: parsed.start.timeOfDayMs,
		currentSpaceUid,
		initialSpaceUids: [
			...spaceUids,
		],
	} satisfies StartSchema.Type;
	const config = prepareGameConfigFn({
		...parsed,
		start,
	});
	const missing = spaceUids.find((uid) => !config.spaces.some((space) => space.uid === uid));
	const space = config.spaces.find(({ uid }) => uid === currentSpaceUid);
	if (missing !== undefined || space === undefined)
		return yield* Effect.fail(
			new Error(`The tutorial pack has no Space ${missing ?? currentSpaceUid}.`),
		);
	const urls = new Map(
		pack.resources.map(({ uid, url }) => [
			uid,
			url,
		]),
	);
	const resource = yield* createExampleGameFx({
		config,
		simpleMode: false,
		resources: pack.resources.map(({ uid, type }) => ({
			uid,
			type,
		})),
		getResourceUrlFn: (uid) => {
			const url = urls.get(uid);
			if (url === undefined) throw new Error(`Tutorial resource ${uid} is unavailable.`);
			return url;
		},
	});
	return {
		resource,
		space,
	};
});
