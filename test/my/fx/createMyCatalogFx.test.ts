import { it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Result, Scope } from "effect";
import { TestClock } from "effect/testing";
import { beforeEach, expect, vi } from "vitest";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";

interface Request {
	readonly fetch: typeof fetch;
	readonly signal: AbortSignal;
}

const rpc = vi.hoisted(() => ({
	productsFn: vi.fn<(input: Request) => Promise<readonly ProductSchema.Type[]>>(),
	entitlementsFn: vi.fn<(input: Request) => Promise<readonly EntitlementSchema.Type[]>>(),
	syncFn: vi.fn<(input: Request) => Promise<readonly EntitlementSchema.Type[]>>(),
	catalogFn:
		vi.fn<
			(
				input: Request & {
					readonly data: {
						readonly url: string;
					};
				},
			) => Promise<PackCatalogSchema.Type>
		>(),
}));
vi.mock("~/entitlement/serverfn/syncEntitlementsFn", () => ({
	syncEntitlementsFn: rpc.syncFn,
}));

vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
	readEntitlementsFn: rpc.entitlementsFn,
}));

const publicFetchFn = vi.fn<typeof fetch>(async (input, init): Promise<Response> => {
	const signal = init?.signal;
	if (signal == null) throw new Error("Catalog reads require cancellation.");
	if (String(input).endsWith("/catalog/stripe.json"))
		return Response.json(
			await rpc.productsFn({
				fetch: publicFetchFn,
				signal,
			}),
		);
	const source = new URL("../../", String(input)).href;
	return Response.json(
		await rpc.catalogFn({
			fetch: publicFetchFn,
			signal,
			data: {
				url: source,
			},
		}),
	);
});

const source = "https://packs.example.test/";
const otherSource = "https://other.example.test/";
const productFn = (id: string): ProductSchema.Type => ({
	id,
	license: id,
	name: id,
	price: null,
	discount: null,
	type: "premium",
	kind: "serapack",
	pack: id,
});

beforeEach(() => {
	vi.stubGlobal("fetch", publicFetchFn);
	publicFetchFn.mockClear();
	rpc.productsFn.mockReset().mockResolvedValue([]);
	rpc.entitlementsFn.mockReset().mockResolvedValue([]);
	rpc.syncFn.mockReset().mockResolvedValue([]);
	rpc.catalogFn.mockReset().mockImplementation(async ({ data }) => ({
		url: data.url,
		channel: "premium",
		games: [],
	}));
});

it.effect(
	"shares independent pending reads and refreshes every successful projection only on explicit invalidation",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const products = yield* Deferred.make<readonly ProductSchema.Type[]>();
				const entitlements = yield* Deferred.make<readonly EntitlementSchema.Type[]>();
				const catalogResult = yield* Deferred.make<PackCatalogSchema.Type>();
				const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
				rpc.productsFn.mockImplementationOnce(() => runPromiseFn(Deferred.await(products)));
				rpc.entitlementsFn.mockImplementationOnce(() =>
					runPromiseFn(Deferred.await(entitlements)),
				);
				rpc.catalogFn.mockImplementationOnce(() =>
					runPromiseFn(Deferred.await(catalogResult)),
				);
				const catalog = yield* createMyCatalogFx({
					catalogUrls: [
						source,
						source,
					],
					fetchFn: fetch,
				});
				const ownership = yield* catalog.readEntitlementsFx.pipe(Effect.forkChild);
				yield* TestClock.adjust(0);
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(1);
				expect(publicFetchFn).not.toHaveBeenCalled();
				const first = yield* catalog.readFx.pipe(Effect.forkChild);
				yield* TestClock.adjust(0);
				yield* catalog.invalidateFx;
				const third = yield* catalog.readFx.pipe(Effect.forkChild);
				yield* TestClock.adjust(0);
				expect(rpc.productsFn).toHaveBeenCalledTimes(1);
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(1);
				expect(rpc.catalogFn).toHaveBeenCalledTimes(1);
				yield* Deferred.succeed(products, []);
				yield* Deferred.succeed(entitlements, []);
				yield* Deferred.succeed(catalogResult, {
					url: source,
					channel: "premium",
					games: [],
				});
				expect(yield* Fiber.join(ownership)).toEqual([]);
				const snapshot = yield* Fiber.join(first);
				expect(yield* Fiber.join(third)).toEqual(snapshot);
				expect(yield* catalog.readFx).toEqual(snapshot);
				expect(rpc.productsFn).toHaveBeenCalledTimes(1);
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(1);
				expect(rpc.catalogFn).toHaveBeenCalledTimes(1);
				yield* catalog.invalidateFx;
				yield* catalog.readFx;
				expect(rpc.productsFn).toHaveBeenCalledTimes(2);
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(2);
				expect(rpc.catalogFn).toHaveBeenCalledTimes(2);
			}),
		),
);

it.effect(
	"retries failed projections immediately and expires ownership independently of five-minute products and sources",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				rpc.productsFn.mockRejectedValueOnce(new Error("Products unavailable."));
				rpc.entitlementsFn.mockRejectedValueOnce(
					new Response(null, {
						status: 503,
					}),
				);
				rpc.catalogFn.mockRejectedValueOnce(new Error("Source unavailable."));
				const catalog = yield* createMyCatalogFx({
					catalogUrls: [
						source,
					],
					fetchFn: fetch,
				});
				const rejected = yield* catalog.readFx;
				expect(Result.isFailure(rejected.products)).toBe(true);
				expect(Result.isFailure(rejected.entitlements)).toBe(true);
				expect(rpc.entitlementsFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
				expect(rejected.sources).toEqual([
					{
						url: source,
						status: "error",
					},
				]);
				const ready = yield* catalog.readFx;
				expect(Result.isSuccess(ready.products)).toBe(true);
				expect(Result.isSuccess(ready.entitlements)).toBe(true);
				expect(ready.sources[0]?.status).toBe("ready");
				yield* TestClock.adjust(29_999);
				yield* catalog.readFx;
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(2);
				yield* TestClock.adjust(1);
				yield* catalog.readFx;
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(3);
				expect(rpc.productsFn).toHaveBeenCalledTimes(2);
				expect(rpc.catalogFn).toHaveBeenCalledTimes(2);
				yield* TestClock.adjust(269_999);
				yield* catalog.readFx;
				expect(rpc.productsFn).toHaveBeenCalledTimes(2);
				expect(rpc.catalogFn).toHaveBeenCalledTimes(2);
				yield* TestClock.adjust(1);
				yield* catalog.readFx;
				expect(rpc.productsFn).toHaveBeenCalledTimes(3);
				expect(rpc.catalogFn).toHaveBeenCalledTimes(3);
			}),
		),
);

it.effect("keeps account-bound factories and exact configured sources isolated", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const aliceFetchFn = vi.fn<typeof fetch>();
			const bobFetchFn = vi.fn<typeof fetch>();
			rpc.productsFn.mockResolvedValue([
				productFn("shared"),
			]);
			rpc.entitlementsFn.mockImplementation(async ({ fetch: fetchFn }) => [
				{
					code: "shared",
					product: "shared",
					feature: fetchFn === aliceFetchFn ? "alice" : "bob",
				},
			]);
			const alice = yield* createMyCatalogFx({
				catalogUrls: [
					source,
				],
				fetchFn: aliceFetchFn,
			});
			const bob = yield* createMyCatalogFx({
				catalogUrls: [
					source,
					otherSource,
				],
				fetchFn: bobFetchFn,
			});
			const aliceSnapshot = yield* alice.readFx;
			const bobSnapshot = yield* bob.readFx;
			expect(aliceSnapshot.products).toEqual(
				Result.succeed([
					productFn("shared"),
				]),
			);
			expect(bobSnapshot.products).toEqual(
				Result.succeed([
					productFn("shared"),
				]),
			);
			expect(aliceSnapshot.sources.map(({ url }) => url)).toEqual([
				source,
			]);
			expect(bobSnapshot.sources.map(({ url }) => url)).toEqual([
				source,
				otherSource,
			]);
			expect(
				rpc.catalogFn.mock.calls.map(([input]) => [
					input.fetch,
					input.data.url,
				]),
			).toEqual([
				[
					publicFetchFn,
					source,
				],
				[
					publicFetchFn,
					source,
				],
				[
					publicFetchFn,
					otherSource,
				],
			]);
			expect(aliceSnapshot.entitlements).toEqual(
				Result.succeed([
					{
						code: "shared",
						product: "shared",
						feature: "alice",
					},
				]),
			);
			expect(bobSnapshot.entitlements).toEqual(
				Result.succeed([
					{
						code: "shared",
						product: "shared",
						feature: "bob",
					},
				]),
			);
			expect(publicFetchFn.mock.calls.every(([, init]) => init?.credentials === "omit")).toBe(
				true,
			);
			expect(aliceFetchFn).not.toHaveBeenCalled();
			expect(bobFetchFn).not.toHaveBeenCalled();
			yield* alice.invalidateFx;
			yield* alice.readFx;
			expect(yield* bob.readFx).toEqual(bobSnapshot);
			expect(rpc.entitlementsFn.mock.calls.map(([input]) => input.fetch)).toEqual([
				aliceFetchFn,
				bobFetchFn,
				aliceFetchFn,
			]);
			const refreshed = [
				{
					product: "shared",
					code: "shared",
					feature: "alice-refreshed",
				},
			];
			rpc.syncFn.mockResolvedValueOnce(refreshed);
			yield* alice.refreshFx;
			expect((yield* alice.readFx).entitlements).toEqual(Result.succeed(refreshed));
			expect(yield* bob.readFx).toEqual(bobSnapshot);
			expect(rpc.entitlementsFn).toHaveBeenCalledTimes(3);
			rpc.syncFn.mockRejectedValueOnce(
				new Response(null, {
					status: 503,
				}),
			);
			expect(Result.isFailure(yield* Effect.result(alice.refreshFx))).toBe(true);
			expect(rpc.syncFn.mock.calls[1]?.[0].signal.aborted).toBe(true);
			expect((yield* alice.readFx).entitlements).toEqual(Result.succeed(refreshed));
			expect(rpc.entitlementsFn).toHaveBeenCalledTimes(3);
			expect(yield* bob.readFx).toEqual(bobSnapshot);
		}),
	),
);

it.effect(
	"retains shared producers for a remaining reader and aborts all projections after the last waiter leaves",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				rpc.productsFn.mockImplementationOnce(() => new Promise(() => undefined));
				rpc.entitlementsFn.mockImplementationOnce(() => new Promise(() => undefined));
				rpc.catalogFn.mockImplementationOnce(() => new Promise(() => undefined));
				const catalog = yield* createMyCatalogFx({
					catalogUrls: [
						source,
					],
					fetchFn: fetch,
				});
				const first = yield* catalog.readFx.pipe(Effect.forkChild);
				const second = yield* catalog.readFx.pipe(Effect.forkChild);
				yield* TestClock.adjust(0);
				const signals = [
					rpc.productsFn.mock.calls[0]?.[0].signal,
					rpc.entitlementsFn.mock.calls[0]?.[0].signal,
					rpc.catalogFn.mock.calls[0]?.[0].signal,
				];
				expect(signals.every((signal) => signal?.aborted === false)).toBe(true);
				yield* Fiber.interrupt(first);
				expect(signals.every((signal) => signal?.aborted === false)).toBe(true);
				yield* Fiber.interrupt(second);
				expect(signals.every((signal) => signal?.aborted === true)).toBe(true);
				const resumed = yield* catalog.readFx;
				expect(Result.isSuccess(resumed.products)).toBe(true);
				expect(Result.isSuccess(resumed.entitlements)).toBe(true);
				expect(resumed.sources[0]?.status).toBe("ready");
				expect(rpc.productsFn).toHaveBeenCalledTimes(2);
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(2);
				expect(rpc.catalogFn).toHaveBeenCalledTimes(2);
			}),
		),
);

it.effect(
	"document Scope retirement aborts every pending transport and interrupts its reader",
	() =>
		Effect.gen(function* () {
			rpc.productsFn.mockImplementationOnce(() => new Promise(() => undefined));
			rpc.entitlementsFn.mockImplementationOnce(() => new Promise(() => undefined));
			rpc.catalogFn.mockImplementationOnce(() => new Promise(() => undefined));
			const documentScope = yield* Scope.make();
			rpc.syncFn.mockImplementationOnce(() => new Promise(() => undefined));
			const catalog = yield* createMyCatalogFx({
				catalogUrls: [
					source,
				],
				fetchFn: fetch,
			}).pipe(Effect.provideService(Scope.Scope, documentScope));
			const pending = yield* catalog.readFx.pipe(Effect.forkChild);
			const refreshing = yield* catalog.refreshFx.pipe(Effect.forkChild);
			const queued = yield* catalog.refreshFx.pipe(Effect.forkChild);
			yield* TestClock.adjust(0);
			yield* Scope.close(documentScope, Exit.void);
			const exit = yield* Fiber.await(pending);
			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			const refreshExit = yield* Fiber.await(refreshing);
			expect(Exit.isFailure(refreshExit) && Cause.hasInterruptsOnly(refreshExit.cause)).toBe(
				true,
			);
			const queuedExit = yield* Fiber.await(queued);
			expect(Exit.isFailure(queuedExit) && Cause.hasInterruptsOnly(queuedExit.cause)).toBe(
				true,
			);
			expect(rpc.syncFn).toHaveBeenCalledOnce();
			for (const signal of [
				rpc.productsFn.mock.calls[0]?.[0].signal,
				rpc.entitlementsFn.mock.calls[0]?.[0].signal,
				rpc.catalogFn.mock.calls[0]?.[0].signal,
				rpc.syncFn.mock.calls[0]?.[0].signal,
			])
				expect(signal?.aborted).toBe(true);
		}),
);

it.effect(
	"late shared transport completion cannot return or replace ownership accepted by refresh",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const previousProducts = yield* Deferred.make<readonly ProductSchema.Type[]>();
				const previousEntitlements =
					yield* Deferred.make<readonly EntitlementSchema.Type[]>();
				const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
				const previousResponse = runPromiseFn(Deferred.await(previousProducts));
				const previousOwnership = runPromiseFn(Deferred.await(previousEntitlements));
				rpc.productsFn.mockImplementationOnce(() => previousResponse);
				rpc.entitlementsFn.mockImplementationOnce(() => previousOwnership);
				const refreshed = [
					{
						product: "current",
						code: "current",
						feature: "mini",
					},
				];
				rpc.syncFn.mockResolvedValue(refreshed);
				rpc.productsFn.mockResolvedValueOnce([
					productFn("current"),
				]);
				const catalog = yield* createMyCatalogFx({
					catalogUrls: [
						source,
					],
					fetchFn: fetch,
				});
				const previous = yield* catalog.readFx.pipe(Effect.forkChild);
				const ownership = yield* catalog.readEntitlementsFx.pipe(Effect.forkChild);
				yield* TestClock.adjust(0);
				yield* catalog.refreshFx;
				yield* Fiber.interrupt(previous);
				const current = yield* catalog.readFx;
				expect(current.entitlements).toEqual(Result.succeed(refreshed));
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(1);
				expect(rpc.syncFn.mock.calls[0]?.[0].fetch).toBe(fetch);
				expect(current.products).toEqual(
					Result.succeed([
						productFn("current"),
					]),
				);
				yield* Deferred.succeed(previousProducts, [
					productFn("obsolete"),
				]);
				yield* Effect.promise(() => previousResponse);
				yield* Deferred.succeed(previousEntitlements, []);
				yield* Effect.promise(() => previousOwnership);
				yield* TestClock.adjust(0);
				expect(yield* Fiber.join(ownership)).toEqual(refreshed);
				expect(yield* catalog.readFx).toEqual(current);
				expect(rpc.productsFn).toHaveBeenCalledTimes(2);
				yield* TestClock.adjust(29_999);
				expect((yield* catalog.readFx).entitlements).toEqual(Result.succeed(refreshed));
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(1);
				yield* TestClock.adjust(1);
				expect((yield* catalog.readFx).entitlements).toEqual(Result.succeed([]));
				expect(rpc.entitlementsFn).toHaveBeenCalledTimes(2);
			}),
		),
);

it.effect("orders separate reconciliations before accepting their account projections", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const previous = yield* Deferred.make<readonly EntitlementSchema.Type[]>();
			const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
			rpc.syncFn.mockImplementationOnce(() => runPromiseFn(Deferred.await(previous)));
			const current = [
				{
					product: "current",
					code: "current",
					feature: "mini",
				},
			];
			rpc.syncFn.mockResolvedValueOnce(current);
			const catalog = yield* createMyCatalogFx({
				catalogUrls: [],
				fetchFn: fetch,
			});
			const first = yield* catalog.refreshFx.pipe(Effect.forkChild);
			yield* TestClock.adjust(0);
			const second = yield* catalog.refreshFx.pipe(Effect.forkChild);
			yield* TestClock.adjust(0);
			const started = rpc.syncFn.mock.calls.length;
			yield* Deferred.succeed(previous, []);
			yield* Fiber.join(first);
			yield* Fiber.join(second);
			expect(started).toBe(1);
			expect(rpc.syncFn).toHaveBeenCalledTimes(2);
			expect(yield* catalog.readEntitlementsFx).toEqual(current);
			expect(rpc.entitlementsFn).not.toHaveBeenCalled();
		}),
	),
);
