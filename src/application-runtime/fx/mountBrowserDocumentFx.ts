import { Deferred, Effect, type Scope } from "effect";

/** Retains the mounted view's Scope until document discard; bfcache preserves its live owners. */
export const mountBrowserDocumentFx = Effect.fn("mountBrowserDocumentFx")(
	<Failure>(mountFx: Effect.Effect<unknown, Failure, Scope.Scope>) =>
		Effect.scoped(
			Effect.gen(function* () {
				const discarded = yield* Deferred.make<void>();
				yield* Effect.acquireRelease(
					Effect.sync(() => {
						const onPageHideFn = (event: PageTransitionEvent) => {
							if (!event.persisted)
								Effect.runSync(Deferred.succeed(discarded, undefined));
						};
						window.addEventListener("pagehide", onPageHideFn);
						return onPageHideFn;
					}),
					(onPageHideFn) =>
						Effect.sync(() => window.removeEventListener("pagehide", onPageHideFn)),
				);
				// A successful mount retains resources. Discard interrupts and joins pending startup before Scope cleanup.
				yield* mountFx.pipe(
					Effect.andThen(Effect.never),
					Effect.raceFirst(Deferred.await(discarded)),
				);
			}),
		),
);
