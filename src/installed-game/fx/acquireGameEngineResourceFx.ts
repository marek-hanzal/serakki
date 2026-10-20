import { Cause, Effect, Exit } from "effect";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { type Game } from "~/installed-game/type/Game";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
export namespace acquireGameEngineResourceFx {
	export type RecordCleanupExitFx = (exit: Exit.Exit<void, unknown>) => Effect.Effect<void>;

	export interface Props {
		/** Publishes this acquisition's exact rollback result before canonical failure handling. */
		readonly recordCleanupExitFx?: RecordCleanupExitFx;
		readonly beforeCreateFx?: Effect.Effect<void, unknown, never>;
		readonly createGameFx: (packageId: string) => Effect.Effect<Game, unknown, never>;
		readonly packageId: string;
		readonly rememberPackageFx: (packageId: string) => Effect.Effect<void, unknown, never>;
	}
}

const discardFailedAcquisitionFx = Effect.fn("discardFailedAcquisitionFx")(
	(
		game: Game,
		acquisitionCause: Cause.Cause<unknown>,
		recordCleanupExitFx: acquireGameEngineResourceFx.RecordCleanupExitFx,
	): Effect.Effect<never, unknown, never> =>
		Effect.exit(game.disposeWithoutSaveFx).pipe(
			Effect.flatMap((disposeExit) =>
				Effect.gen(function* () {
					yield* recordCleanupExitFx(disposeExit);
					if (Exit.isSuccess(disposeExit))
						return yield* Effect.failCause(acquisitionCause);
					const failure = readExactCauseFailureFn(disposeExit.cause);
					const cause = failure._tag === "Some" ? failure.value : disposeExit.cause;
					return yield* Effect.fail(
						cause instanceof CriticalGameLifecycleError
							? cause
							: new CriticalGameLifecycleError({
									operation: "engine-ownership",
									cause,
								}),
					);
				}),
			),
		),
);

/**
 * Owns the complete selected-package bootstrap transaction. Once a Game exists,
 * every failed or aborted validation/adoption path discards it before surfacing.
 */
export const acquireGameEngineResourceFx = Effect.fn("acquireGameEngineResourceFx")(
	({
		recordCleanupExitFx = () => Effect.void,
		beforeCreateFx = Effect.void,
		createGameFx,
		packageId,
		rememberPackageFx,
	}: acquireGameEngineResourceFx.Props) =>
		beforeCreateFx.pipe(
			Effect.andThen(
				Effect.uninterruptibleMask((restoreFx) =>
					Effect.gen(function* () {
						const game = yield* restoreFx(createGameFx(packageId));
						const adoptionExit = yield* Effect.exit(
							restoreFx(
								Effect.gen(function* () {
									if (game.directory.packageId !== packageId) {
										return yield* Effect.fail(
											new CriticalGameLifecycleError({
												operation: "engine-ownership",
												cause: new Error(
													`Game Engine creation returned package ${game.directory.packageId} for requested package ${packageId}.`,
												),
											}),
										);
									}
									yield* rememberPackageFx(packageId).pipe(
										Effect.catch(() => Effect.void),
									);
									return yield* createGameEngineResourceFx(game);
								}),
							),
						);
						if (Exit.isFailure(adoptionExit)) {
							return yield* discardFailedAcquisitionFx(
								game,
								adoptionExit.cause,
								recordCleanupExitFx,
							);
						}
						return adoptionExit.value;
					}),
				),
			),
		) satisfies Effect.Effect<InstalledGameEngineResource, unknown, never>,
);
