import { Effect, Exit, Scope } from "effect";
import type { RouteLease } from "~studio/application-shell/type/RouteLease";

/** A loader owns provisional preparation until mount; the displayed route then retains its Scope. */
export const createRouteLeaseFx = Effect.fn("createRouteLeaseFx")(function* <
	Value,
	Error,
	Requirements,
>(loadFx: Effect.Effect<Value, Error, Requirements | Scope.Scope>, signal?: AbortSignal) {
	return yield* Effect.uninterruptibleMask((restoreFx) =>
		Effect.gen(function* () {
			const parent = yield* Effect.scope;
			const registration = yield* Scope.fork(parent);
			const scope = yield* Scope.make();
			const closeExitFx = yield* Effect.cached(
				Scope.close(scope, Exit.void).pipe(Effect.exit, Effect.uninterruptible),
			);
			yield* Scope.addFinalizer(
				registration,
				closeExitFx.pipe(Effect.flatMap((exit) => exit)),
			);
			// Keep parent registration until resources settle; detaching then only replays this same Exit.
			const closeFx = closeExitFx.pipe(
				Effect.flatMap((exit) =>
					Scope.close(registration, Exit.void).pipe(Effect.exit, Effect.andThen(exit)),
				),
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
