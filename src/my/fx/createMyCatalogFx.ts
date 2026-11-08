import { Cache, Effect, Exit, Fiber, Option, Semaphore } from "effect";
import { match } from "ts-pattern";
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
	const products = yield* Cache.makeWith(
		(_key: void) => readInScopeFx(readHttpStripeCatalogFx(publicFetchFn)),
		{
			capacity: 1,
			timeToLive: (exit) => (Exit.isSuccess(exit) ? "5 minutes" : 0),
		},
	);
	const productsFx = Cache.get(products, undefined);
	const invalidateProductsFx = Cache.getSuccess(products, undefined).pipe(
		Effect.flatMap((current) =>
			Option.isSome(current) ? Cache.invalidate(products, undefined) : Effect.void,
		),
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
			Effect.gen(function* () {
				const cache = yield* Cache.makeWith(
					(_key: void) =>
						readInScopeFx(
							readHttpPackCatalogFx({
								url,
								fetchFn: publicFetchFn,
							}),
						),
					{
						capacity: 1,
						timeToLive: (exit) => (Exit.isSuccess(exit) ? "5 minutes" : 0),
					},
				);
				return {
					url,
					readFx: Cache.get(cache, undefined),
					invalidateFx: Cache.getSuccess(cache, undefined).pipe(
						Effect.flatMap((current) =>
							Option.isSome(current)
								? Cache.invalidate(cache, undefined)
								: Effect.void,
						),
					),
				};
			}),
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
								match(result)
									.returnType<MyCatalog.Source>()
									.with(
										{
											_tag: "Success",
										},
										(result) => ({
											url,
											status: "ready",
											catalog: result.success,
										}),
									)
									.with(
										{
											_tag: "Failure",
										},
										() => ({
											url,
											status: "error",
										}),
									)
									.exhaustive(),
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
