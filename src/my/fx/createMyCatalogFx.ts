import { Cache, Effect, Exit, Fiber, Option, Semaphore } from "effect";
import { readHttpPackCatalogFx } from "~/pack-catalog/fx/readHttpPackCatalogFx";
import { readHttpStripeCatalogFx } from "~/stripe/fx/readHttpStripeCatalogFx";
import { readHttpEntitlementsFx } from "~/entitlement/fx/readHttpEntitlementsFx";
import { syncHttpEntitlementsFx } from "~/entitlement/fx/syncHttpEntitlementsFx";
import { createHttpStripeCheckoutFx } from "~/stripe/fx/createHttpStripeCheckoutFx";
import type { MyCatalog } from "../service/MyCatalog";

/** Native Effect caches share pending reads and retain only successful account/source projections. */
export const createMyCatalogFx = Effect.fn("createMyCatalogFx")(function* ({
	catalogUrls,
	fetchFn,
	publicFetchFn = fetch,
}: {
	readonly catalogUrls: readonly string[];
	readonly fetchFn: typeof fetch;
	readonly publicFetchFn?: typeof fetch;
}) {
	const scope = yield* Effect.scope;
	const readInScopeFx = <A, E>(readFx: Effect.Effect<A, E>) =>
		Effect.gen(function* () {
			const fiber = yield* Effect.forkIn(readFx, scope);
			return yield* Fiber.join(fiber).pipe(Effect.ensuring(Fiber.interrupt(fiber)));
		});
	const [productsFx, invalidateProductsFx] = yield* Effect.cachedInvalidateWithTTL(
		readInScopeFx(readHttpStripeCatalogFx(publicFetchFn)),
		(exit) => (Exit.isSuccess(exit) ? "5 minutes" : 0),
	);
	const entitlements = yield* Cache.makeWith(
		(_key: void) => readInScopeFx(readHttpEntitlementsFx(fetchFn)),
		{
			capacity: 1,
			timeToLive: (exit) => (Exit.isSuccess(exit) ? "30 seconds" : 0),
		},
	);
	const readEntitlementsFx = Effect.gen(function* () {
		const result = yield* Effect.result(Cache.get(entitlements, undefined));
		// Refresh can replace the entry while this reader still awaits its previous producer.
		const current = yield* Cache.getSuccess(entitlements, undefined);
		return yield* Option.isSome(current)
			? Effect.succeed(current.value)
			: Effect.fromResult(result);
	});
	// Like the other projections, invalidation clears settled values and keeps shared pending reads.
	const invalidateEntitlementsFx = Cache.getSuccess(entitlements, undefined).pipe(
		Effect.flatMap((current) =>
			Option.isSome(current) ? Cache.invalidate(entitlements, undefined) : Effect.void,
		),
	);
	const sources = yield* Effect.forEach(
		[
			...new Set(catalogUrls),
		],
		(url) =>
			Effect.map(
				Effect.cachedInvalidateWithTTL(
					readInScopeFx(
						readHttpPackCatalogFx({
							url,
							fetchFn: publicFetchFn,
						}),
					),
					(exit) => (Exit.isSuccess(exit) ? "5 minutes" : 0),
				),
				([readFx, invalidateFx]) => ({
					url,
					readFx,
					invalidateFx,
				}),
			),
	);
	const invalidatePublicFx = Effect.all(
		[
			invalidateProductsFx,
			...sources.map((source) => source.invalidateFx),
		],
		{
			discard: true,
		},
	);
	const invalidateFx = invalidatePublicFx.pipe(Effect.andThen(invalidateEntitlementsFx));
	const refreshes = yield* Semaphore.make(1);
	yield* Effect.addFinalizer(() => invalidateFx);
	return {
		readEntitlementsFx,
		refreshFx: readInScopeFx(
			refreshes.withPermits(1)(
				syncHttpEntitlementsFx(fetchFn).pipe(
					Effect.ensuring(invalidatePublicFx),
					Effect.flatMap((rows) => Cache.set(entitlements, undefined, rows)),
				),
			),
		),
		createCheckoutFx: (input) => readInScopeFx(createHttpStripeCheckoutFx(fetchFn, input)),
		readFx: Effect.all(
			{
				products: Effect.result(productsFx),
				entitlements: Effect.result(readEntitlementsFx),
				sources: Effect.forEach(
					sources,
					({ url, readFx }) =>
						Effect.map(
							Effect.result(readFx),
							(result): MyCatalog.Source =>
								result._tag === "Success"
									? {
											url,
											status: "ready",
											catalog: result.success,
										}
									: {
											url,
											status: "error",
										},
						),
					{
						concurrency: "unbounded",
					},
				),
			},
			{
				concurrency: "unbounded",
			},
		),
		invalidateFx,
	} satisfies MyCatalog;
});
