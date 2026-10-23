import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
/** Provisional acquisition remains scoped until adoption; only confirmed reset may recover bad saves. */
export const acquireHostedGameFx = Effect.fn("acquireHostedGameFx")(
	(
		packageId: string,
		newGame = false,
		onAdoptFn: (resource: InstalledGameEngineResource) => void = () => undefined,
	) =>
		Effect.gen(function* () {
			const service = yield* GameEngineResourceFx;
			const acquireFx = Effect.scoped(
				Effect.gen(function* () {
					const lease = yield* service.acquireLeaseFx({
						packageId,
					});
					return yield* service.adoptLeaseFx(lease).pipe(
						Effect.tap((resource) => Effect.sync(() => onAdoptFn(resource))),
						Effect.uninterruptible,
					);
				}),
			);
			const resource = yield* acquireFx.pipe(
				Effect.catchCause((cause) => {
					const failure = readExactCauseFailureFn(cause);
					if (
						!newGame ||
						Option.isNone(failure) ||
						!(failure.value instanceof GameSaveBootstrapError)
					)
						return Effect.failCause(cause);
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
