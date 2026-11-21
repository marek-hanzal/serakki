import { Cause, Effect, Exit } from "effect";
import { match } from "ts-pattern";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { type Game } from "~/installed-game/type/Game";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
export namespace acquireGameEngineResourceFx {
	export interface Props {
		readonly createGameFx: (packageId: string) => Effect.Effect<Game, unknown, never>;
		readonly packageId: string;
		readonly rememberPackageFx: (packageId: string) => Effect.Effect<void, unknown, never>;
	}
}

const discardFailedAcquisitionFx = Effect.fn("discardFailedAcquisitionFx")(
	(game: Game, acquisitionCause: Cause.Cause<unknown>): Effect.Effect<never, unknown, never> =>
		Effect.exit(game.disposeWithoutSaveFx).pipe(
			Effect.flatMap((disposeExit) =>
				Effect.gen(function* () {
					if (Exit.isSuccess(disposeExit))
						return yield* Effect.failCause(acquisitionCause);
					const failure = readExactCauseFailureFn(disposeExit.cause);
					const cause = match(failure)
						.with(
							{
								_tag: "Some",
							},
							({ value }) => value,
						)
						.with(
							{
								_tag: "None",
							},
							() => disposeExit.cause,
						)
						.exhaustive();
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
 * every failed validation or adoption discards it before surfacing. The Game
 * lifetime owner runs it uninterruptibly, so no caller can abort it midway.
 */
export const acquireGameEngineResourceFx = Effect.fn("acquireGameEngineResourceFx")(
	({ createGameFx, packageId, rememberPackageFx }: acquireGameEngineResourceFx.Props) =>
		Effect.gen(function* () {
			const game = yield* createGameFx(packageId);
			const adoptionExit = yield* Effect.exit(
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
					yield* rememberPackageFx(packageId).pipe(Effect.catch(() => Effect.void));
					return yield* createGameEngineResourceFx(game);
				}),
			);
			if (Exit.isFailure(adoptionExit)) {
				return yield* discardFailedAcquisitionFx(game, adoptionExit.cause);
			}
			return adoptionExit.value;
		}) satisfies Effect.Effect<InstalledGameEngineResource, unknown, never>,
);
