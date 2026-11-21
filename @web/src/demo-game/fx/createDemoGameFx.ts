import type { DemoGame } from "~web/demo-game/type/DemoGame";
import { readDemoResourceUrlFn } from "~web/demo-game/fn/readDemoResourceUrlFn";
import { Effect, Exit, Scope } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createExampleGameFx } from "~/playable-game/fx/createExampleGameFx";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { readGamePackFx } from "~web/game-pack/fx/readGamePackFx";
import { siteContent } from "~web/site-home/constant/siteContent";
import { readDemoConfigFn } from "~web/demo-game/fn/readDemoConfigFn";

/** Manifest admission precedes canonical session acquisition; the caller owns that session scope. */
export const createDemoGameFx = Effect.fn("createDemoGameFx")(
	({
		spaceUid,
		onFailureFn,
		simpleMode = false,
	}: {
		readonly spaceUid: number;
		readonly onFailureFn: () => void;
		readonly simpleMode?: boolean;
	}) =>
		Effect.gen(function* () {
			const pack = yield* readGamePackFx({
				url: siteContent.packUrl,
				expectedHash: siteContent.packHash,
				expectedProjectId: siteContent.projectId,
			});
			const resourcesByUid = new Map(
				pack.resources.map((resource) => [
					resource.uid,
					resource,
				]),
			);
			const getResourceUrlFn: PlayableGame["getResourceUrlFn"] = (uid) => {
				const resource = resourcesByUid.get(uid);
				return resource === undefined
					? ""
					: readDemoResourceUrlFn(siteContent.packUrl, resource);
			};
			const scope = yield* Scope.make();
			const acquireFx = Effect.gen(function* () {
				const resource = yield* createExampleGameFx({
					config: prepareGameConfigFn(
						readDemoConfigFn(pack.config, spaceUid),
						"compiled",
					),
					simpleMode,
					resources: pack.resources,
					getResourceUrlFn,
				});
				const unsubscribeFn = resource.subscribeCriticalFailureFn(onFailureFn);
				yield* Effect.addFinalizer(() => Effect.sync(unsubscribeFn));
				return {
					game: resource.game,
					closeFx: Scope.close(scope, Exit.void),
				} satisfies DemoGame;
			});
			return yield* Scope.provide(scope)(acquireFx).pipe(
				Effect.onExit((exit) =>
					Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void,
				),
			);
		}),
);
