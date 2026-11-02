import { Effect } from "effect";
import { match } from "ts-pattern";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import type { CriticalGameLifecycleOperation } from "~/playable-game/type/CriticalGameLifecycleOperation";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";

/** Presentation retires before the remote session and its host-owned media/storage aggregate. */
export const createGameEngineResourceFx = Effect.fn("createGameEngineResourceFx")(
	<GameType extends PlayableGame>(game: GameType) =>
		Effect.gen(function* () {
			const presentation = yield* createGamePresentationFx();
			let criticalFailure: CriticalGameLifecycleError | null = null;
			let explicitFailurePublication = false;
			const listeners = new Set<() => void>();
			const assertUsableFn = () => {
				if (criticalFailure !== null) throw criticalFailure;
			};
			const markCriticalFailureFn = (
				operation: CriticalGameLifecycleOperation,
				cause: unknown,
			) => {
				if (criticalFailure !== null) return criticalFailure;
				criticalFailure =
					cause instanceof CriticalGameLifecycleError
						? cause
						: new CriticalGameLifecycleError({
								operation,
								cause,
							});
				for (const listenerFn of [
					...listeners,
				])
					listenerFn();
				return criticalFailure;
			};
			const publishSessionFatalFn = () => {
				if (explicitFailurePublication) return;
				const fatal = game.getFatalErrorFn();
				if (fatal === null) return;
				const operation = match(fatal.code)
					.returnType<CriticalGameLifecycleOperation>()
					.with("save-failed", () => "game-save")
					.with("presentation-failed", () => "game-presentation")
					.otherwise(() => "game-runtime");
				markCriticalFailureFn(operation, fatal);
			};
			publishSessionFatalFn();
			game.subscribeFatalErrorFn(publishSessionFatalFn);
			const reportCriticalFailureFn: GameEngine["reportCriticalFailureFn"] = (
				operation,
				cause,
			) => {
				explicitFailurePublication = true;
				try {
					game.failStopFn(
						operation === "game-presentation" ? "presentation" : "host",
						cause,
					);
				} finally {
					explicitFailurePublication = false;
					markCriticalFailureFn(operation, cause);
				}
			};
			const engine: GameEngine<GameType> = {
				...game,
				presentation,
				reportCriticalFailureFn,
				disposeFx: Effect.exit(presentation.retireFx).pipe(
					Effect.flatMap((retirement) =>
						game.disposeFx.pipe(Effect.onExit(() => retirement)),
					),
				),
				disposeWithoutSaveFx: Effect.exit(presentation.retireFx).pipe(
					Effect.flatMap((retirement) =>
						game.disposeWithoutSaveFx.pipe(Effect.onExit(() => retirement)),
					),
				),
			};
			return {
				game: engine,
				getCriticalFailureFn: () => criticalFailure,
				assertUsableFn,
				markCriticalFailureFn,
				subscribeCriticalFailureFn: (listenerFn) => {
					listeners.add(listenerFn);
					return () => {
						listeners.delete(listenerFn);
					};
				},
			} satisfies GameEngineResource<GameType>;
		}),
);
