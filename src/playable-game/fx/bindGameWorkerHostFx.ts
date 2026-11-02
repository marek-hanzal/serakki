import { Effect, Exit, Scope } from "effect";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";

/** Host pause reasons are pushed only on change; closing joins their accepted control messages. */
export const bindGameWorkerHostFx = Effect.fn("bindGameWorkerHostFx")(function* (
	game: GameWorkerClient,
) {
	const lifecycle = yield* RendererLifecycle;
	const scope = yield* Scope.make();
	let active = true;
	let pending = Promise.resolve();
	const retireFx = Effect.promise(() => {
		active = false;
		return pending;
	}).pipe(Effect.ensuring(Scope.close(scope, Exit.void)));
	yield* Effect.addFinalizer(() => retireFx);
	yield* lifecycle
		.subscribeSimulationPauseFx((state) => {
			if (!active) return;
			pending = Promise.all([
				game.setPauseReasonFn("system", state.system),
				game.setPauseReasonFn("viewport", state.viewport),
			]).then(
				() => undefined,
				(cause: unknown) => game.failStopFn("host", cause),
			);
		})
		.pipe(Scope.provide(scope));
	yield* Effect.promise(() => pending);
	return retireFx;
});
