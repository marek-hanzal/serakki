import { Effect, Exit, Fiber, Scope } from "effect";
import type { RouteLease } from "~/application-shell/type/RouteLease";

/** A loader owns provisional preparation until mount; the displayed route then retains its Scope. */
export const createRouteLeaseFx = Effect.fn("createRouteLeaseFx")(function* <
	Value,
	Error,
	Requirements,
>(loadFx: Effect.Effect<Value, Error, Requirements | Scope.Scope>, signal?: AbortSignal) {
	return yield* Effect.uninterruptibleMask((restoreFx) =>
		Effect.gen(function* () {
			const parent = yield* Effect.scope;
			const scope = yield* Scope.fork(parent);
			const closeFiberFx = yield* Effect.cached(
				Scope.close(scope, Exit.void).pipe(
					Effect.exit,
					Effect.uninterruptible,
					Effect.forkIn(parent, {
						uninterruptible: true,
					}),
				),
			);
			// Keep explicit closure joined to the parent even after Scope.close detaches this child.
			const closeFx = closeFiberFx.pipe(
				Effect.flatMap(Fiber.join),
				Effect.flatMap((exit) => exit),
				Effect.uninterruptible,
			);
			const prepared = yield* restoreFx(loadFx.pipe(Scope.provide(scope))).pipe(
				Effect.onError(() => closeFx),
			);
			const runForkFn = Effect.runForkWith(yield* Effect.context<never>());
			let retained = false;
			let generation = 0;
			const tokens = new Set<symbol>();
			const abortFn = () => {
				if (!retained) runForkFn(closeFx);
			};
			signal?.addEventListener("abort", abortFn, {
				once: true,
			});
			yield* Scope.addFinalizer(
				scope,
				Effect.sync(() => signal?.removeEventListener("abort", abortFn)),
			);
			if (signal?.aborted) {
				yield* closeFx;
				return yield* Effect.interrupt;
			}
			return {
				value: prepared,
				closeFx,
				retainFx: Effect.sync(() => {
					retained = true;
					generation += 1;
					const token = Symbol();
					tokens.add(token);
					return Effect.gen(function* () {
						if (!tokens.delete(token)) return;
						const retiringGeneration = generation;
						// A development remount may retain the same route preparation in this commit.
						yield* Effect.yieldNow;
						if (tokens.size === 0 && generation === retiringGeneration) yield* closeFx;
					});
				}),
			} satisfies RouteLease<Value>;
		}),
	);
});
