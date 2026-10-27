import type { DemoGame } from "~/demo-game/type/DemoGame";
import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";
import { Effect, Exit, Scope } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { setSimpleModeFx } from "~/game-runtime/fx/setSimpleModeFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { readGamePackFx } from "~/game-pack/fx/readGamePackFx";
import { websitePlayground } from "~/site-playground/config/websitePlayground";
import { readPlaygroundConfigFn } from "~/site-playground/fn/readPlaygroundConfigFn";

/** Manifest admission precedes canonical session acquisition; the caller owns that session scope. */
export const createDemoGameFx = Effect.fn("createDemoGameFx")(
	({
		templateUid,
		onFailureFn,
		simpleMode = false,
	}: {
		readonly templateUid: string;
		readonly onFailureFn: () => void;
		readonly simpleMode?: boolean;
	}) =>
		Effect.gen(function* () {
			const pack = yield* readGamePackFx({
				url: websitePlayground.packUrl,
				expectedHash: websitePlayground.packHash,
				expectedProjectId: websitePlayground.projectId,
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
					: readHostedResourceUrlFn(websitePlayground.packUrl, resource);
			};
			const scope = yield* Scope.make();
			const acquireFx = Effect.gen(function* () {
				const config = prepareGameConfigFn(
					readPlaygroundConfigFn(pack.config, templateUid),
				);
				const session = yield* Effect.acquireRelease(
					createGameSessionFx({
						config,
					}),
					(game) => game.disposeWithoutSaveFx.pipe(Effect.orDie),
				);
				yield* session.runFx(startFx());
				if (simpleMode) yield* session.runFx(setSimpleModeFx(true));
				const playable = {
					...session,
					config,
					resources: pack.resources,
					getResourceUrlFn,
				} satisfies PlayableGame;
				const resource = yield* createGameEngineResourceFx(playable);
				yield* Effect.addFinalizer(() => resource.game.presentation.retireFx);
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
