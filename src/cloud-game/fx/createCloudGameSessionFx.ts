import { Effect, Fiber } from "effect";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { type IdSchema } from "~/game-value/schema/IdSchema";
import { acquireHostedGameFx } from "~/cloud-game/fx/acquireHostedGameFx";
export namespace createCloudGameSessionFx {
	export interface Output {
		readonly acquireFx: (
			packageId: IdSchema.Type,
			newGame?: boolean,
		) => Effect.Effect<InstalledGameEngineResource, unknown, GameEngineResourceFx>;
		readonly runFx: <Value, Error, Requirements>(
			operationFx: Effect.Effect<Value, Error, Requirements>,
		) => Effect.Effect<Value, Error, Requirements>;
	}
}

/** A routed Game joins its producers before releasing its exact last adopted resource. */
export const createCloudGameSessionFx = Effect.fn("createCloudGameSessionFx")(function* () {
	const scope = yield* Effect.scope;
	const service = yield* GameEngineResourceFx;
	let ownedResource: InstalledGameEngineResource | undefined;
	// Registration precedes command fibers, so Scope closes those producers before final save.
	yield* Effect.addFinalizer(() =>
		Effect.gen(function* () {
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
				acquireHostedGameFx(packageId, newGame, (resource) => {
					ownedResource = resource;
				}),
			),
		runFx,
	} satisfies createCloudGameSessionFx.Output;
});
