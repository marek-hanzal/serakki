import { Effect } from "effect";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";

/** Provisional acquisition remains scoped until adoption; only confirmed reset may recover bad saves. */
export const acquireHostedGameFx = Effect.fn("acquireHostedGameFx")(
	(packageId: string, newGame = false) =>
		Effect.gen(function* () {
			const service = yield* GameEngineResourceFx;
			const acquireFx = Effect.scoped(
				Effect.gen(function* () {
					const lease = yield* service.acquireLeaseFx({
						packageId,
					});
					return yield* service.adoptLeaseFx(lease);
				}),
			);
			const resource = yield* acquireFx.pipe(
				Effect.catch((error) => {
					if (!newGame || !(error instanceof GameSaveBootstrapError))
						return Effect.fail(error);
					return service
						.recoverFailedSaveFx({
							packageId,
						})
						.pipe(Effect.andThen(acquireFx));
				}),
			);
			if (!newGame) return resource;
			yield* service.resetFx({
				resource,
			});
			return yield* acquireFx;
		}),
);
