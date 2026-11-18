import { bindGameWorkerHostFx } from "~/playable-game/fx/bindGameWorkerHostFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import type { DemoGame } from "~web/demo-game/type/DemoGame";
import { readWebsitePackResourceUrlFn } from "~web/site-playground/fn/readWebsitePackResourceUrlFn";
import { Effect, Exit, Scope } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { serializeCompiledGameConfigFn } from "~/game-config/fn/serializeCompiledGameConfigFn";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { readGamePackFx } from "~/game-pack/fx/readGamePackFx";
import { websitePlayground } from "~web/site-playground/config/websitePlayground";
import { readPlaygroundConfigFn } from "~web/site-playground/fn/readPlaygroundConfigFn";

/** Manifest admission precedes canonical session acquisition; the caller owns that session scope. */
export const createDemoGameFx = Effect.fn("createDemoGameFx")(
	({
		spaceUid,
		onFailureFn,
		simpleMode = false,
		clockPreview = false,
	}: {
		readonly spaceUid: number;
		readonly onFailureFn: () => void;
		readonly simpleMode?: boolean;
		readonly clockPreview?: boolean;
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
					: readWebsitePackResourceUrlFn(websitePlayground.packUrl, resource);
			};
			const scope = yield* Scope.make();
			const acquireFx = Effect.gen(function* () {
				const config = prepareGameConfigFn(
					readPlaygroundConfigFn(pack.config, spaceUid),
					"compiled",
				);
				const session = yield* createGameWorkerClientFx({
					sessionId: yield* yield* RuntimeIdentityFx,
					open: {
						config: serializeCompiledGameConfigFn(config),
						initial: {
							kind: "new",
						},
						preferences: {
							simpleMode,
							cheats: clockPreview,
						},
						simulation: {
							mode: clockPreview ? "manual" : "automatic",
							speedUpMultiplier: 1,
						},
						persistence: {
							kind: "none",
						},
					},
				});
				const retireHostFx = yield* bindGameWorkerHostFx(session).pipe(
					Effect.provideService(
						RendererLifecycle,
						yield* createBrowserRendererLifecycleFx(),
					),
				);
				const disposeFx = retireHostFx.pipe(
					Effect.andThen(Effect.tryPromise(() => session.closeFn("discard"))),
				);
				const playable = {
					...session,
					disposeFx,
					disposeWithoutSaveFx: disposeFx,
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
