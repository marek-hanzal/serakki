import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
/** Provisional acquisition remains scoped until adoption; only confirmed reset may recover bad saves. */
export const acquireGameEntryFx = Effect.fn("acquireGameEntryFx")(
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
			if (!newGame) return yield* acquireFx;
			return yield* Effect.matchCauseEffect(acquireFx, {
				onSuccess: (resource) =>
					service
						.resetFx({
							resource,
						})
						.pipe(Effect.andThen(acquireFx)),
				onFailure: (cause) =>
					Effect.gen(function* () {
						const failure = readExactCauseFailureFn(cause);
						if (
							Option.isNone(failure) ||
							!(failure.value instanceof GameSaveBootstrapError) ||
							failure.value.saveKey.packageId !== packageId
						)
							return yield* Effect.failCause(cause);
						const failed = yield* service.failedBootstrapFx;
						if (failed?.packageId !== packageId) return yield* Effect.failCause(cause);
						yield* service.recoverFailedSaveFx({
							packageId,
						});
						return yield* acquireFx;
					}),
			});
		}),
);
