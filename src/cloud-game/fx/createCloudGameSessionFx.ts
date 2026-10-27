import { Cause, Effect, Exit, Fiber } from "effect";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { type IdSchema } from "~/game-value/schema/IdSchema";
import { acquireGameEntryFx } from "~/installed-game/fx/acquireGameEntryFx";
export namespace createCloudGameSessionFx {
	export interface Output {
		readonly acquireFx: (
			packageId: IdSchema.Type,
			newGame?: boolean,
		) => Effect.Effect<InstalledGameEngineResource, unknown, GameEngineResourceFx>;
		readonly runFx: <Value, Error, Requirements>(
			operationFx: Effect.Effect<Value, Error, Requirements>,
		) => Effect.Effect<Value, Error, Requirements>;
		/** Failure Return and route departure join the exact failed acquisition's discard. */
		readonly discardFailedFx: Effect.Effect<void, unknown>;
	}
}

/** A routed Game joins its producers before releasing its exact last adopted resource. */
export const createCloudGameSessionFx = Effect.fn("createCloudGameSessionFx")(function* () {
	const scope = yield* Effect.scope;
	const service = yield* GameEngineResourceFx;
	let ownedResource: InstalledGameEngineResource | undefined;
	let failedDiscardFx: Effect.Effect<void, unknown> | undefined;
	const discardFailedFx = Effect.suspend(() => {
		const discardFx = failedDiscardFx;
		if (discardFx === undefined) return Effect.void;
		return discardFx.pipe(
			Effect.tap(() =>
				Effect.sync(() => {
					if (failedDiscardFx === discardFx) failedDiscardFx = undefined;
				}),
			),
			Effect.uninterruptible,
		);
	});
	// Registration precedes command fibers, so Scope closes those producers before final save.
	yield* Effect.addFinalizer(() =>
		Effect.gen(function* () {
			yield* discardFailedFx;
			const resource = ownedResource;
			if (resource === undefined || (yield* service.currentFx) !== resource) return;
			const result = yield* service.closeFx(resource);
			if (result.type === "finalization-failed") return yield* Effect.die(result.cause);
		}).pipe(Effect.orDie),
	);
	const runFx = <Value, Error, Requirements>(
		operationFx: Effect.Effect<Value, Error, Requirements>,
	) =>
		Effect.forkIn(operationFx, scope).pipe(
			Effect.flatMap((fiber) =>
				Fiber.join(fiber).pipe(Effect.onInterrupt(() => Fiber.interrupt(fiber))),
			),
		);
	return {
		acquireFx: (packageId: IdSchema.Type, newGame?: boolean) =>
			runFx(
				acquireGameEntryFx(packageId, newGame, (resource) => {
					ownedResource = resource;
				}).pipe(
					Effect.onExit((exit) =>
						Effect.gen(function* () {
							// This receipt joins one accepted discard; the installed service still admits its exact state and package.
							failedDiscardFx =
								Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)
									? yield* Effect.cached(service.discardFailedFx(packageId))
									: undefined;
						}),
					),
				),
			),
		runFx,
		discardFailedFx,
	} satisfies createCloudGameSessionFx.Output;
});
