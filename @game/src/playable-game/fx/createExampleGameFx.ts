import { Effect } from "effect";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { serializeCompiledGameConfigFn } from "~/game-config/fn/serializeCompiledGameConfigFn";
import { bindGameWorkerHostFx } from "~/playable-game/fx/bindGameWorkerHostFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

export namespace createExampleGameFx {
	export interface Props extends Pick<PlayableGame, "config" | "resources" | "getResourceUrlFn"> {
		readonly simpleMode: boolean;
	}
}

/**
 * Every example owns a disposable, save-less engine session; it never acquires the installed singleton.
 * The caller's Scope retires the presentation before the session closes.
 */
export const createExampleGameFx = Effect.fn("createExampleGameFx")(function* ({
	config,
	resources,
	getResourceUrlFn,
	simpleMode,
}: createExampleGameFx.Props) {
	const session = yield* createGameWorkerClientFx({
		sessionId: yield* yield* RuntimeIdentityFx,
		open: {
			config: serializeCompiledGameConfigFn(config),
			initial: {
				kind: "new",
			},
			preferences: {
				simpleMode,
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
	const resource = yield* createGameEngineResourceFx({
		...session,
		disposeFx,
		disposeWithoutSaveFx: disposeFx,
		config,
		resources,
		getResourceUrlFn,
	} satisfies PlayableGame);
	yield* Effect.addFinalizer(() => resource.game.presentation.retireFx);
	return resource;
});
