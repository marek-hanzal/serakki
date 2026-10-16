import { it } from "@effect/vitest";
import { Deferred, Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect, vi } from "vitest";
import { createStripeCatalogFx } from "~/stripe/fx/createStripeCatalogFx";
import { productFn } from "./createStripeCatalogFx.test/fixture";

it.effect(
	"expired catalogue refresh rejects provider and admission failures without retaining them or serving stale offers",
	() =>
		Effect.gen(function* () {
			const fetchFn = vi.fn<typeof fetch>(async () =>
				Response.json({
					object: "list",
					data: [
						productFn("prod_first"),
					],
					has_more: false,
				}),
			);
			const catalog = yield* createStripeCatalogFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn,
			});
			expect((yield* catalog.readCatalogFx()).map((product) => product.id)).toEqual([
				"prod_first",
			]);
			fetchFn.mockResolvedValueOnce(
				new Response(null, {
					status: 503,
				}),
			);
			fetchFn.mockResolvedValueOnce(
				Response.json({
					object: "list",
					data: [
						productFn("prod_invalid", {
							kind: "service",
							pack: "invalid",
						}),
					],
					has_more: false,
				}),
			);
			fetchFn.mockResolvedValueOnce(
				Response.json({
					object: "list",
					data: [
						productFn("prod_refreshed"),
					],
					has_more: false,
				}),
			);
			yield* TestClock.adjust("15 minutes");
			for (const reason of [
				"unavailable",
				"source",
			]) {
				const result = yield* catalog.readCatalogFx().pipe(Effect.result);
				expect(Result.isFailure(result) && result.failure.reason).toBe(reason);
			}
			for (let read = 0; read < 2; read++)
				expect((yield* catalog.readCatalogFx()).map((product) => product.id)).toEqual([
					"prod_refreshed",
				]);
			expect(fetchFn).toHaveBeenCalledTimes(4);
		}),
);

it.effect(
	"shared catalogue refresh survives one cancelled caller, aborts after all callers cancel and starts fresh",
	() =>
		Effect.gen(function* () {
			const response = yield* Deferred.make<Response>();
			const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
			const signals: (AbortSignal | null | undefined)[] = [];
			const fetchFn = vi.fn<typeof fetch>((_input, init) => {
				signals.push(init?.signal);
				return runPromiseFn(Deferred.await(response), {
					signal: init?.signal ?? undefined,
				});
			});
			const catalog = yield* createStripeCatalogFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn,
			});
			const first = yield* catalog.readCatalogFx().pipe(Effect.forkChild);
			const second = yield* catalog.readCatalogFx().pipe(Effect.forkChild);
			yield* Effect.yieldNow;
			expect(fetchFn).toHaveBeenCalledTimes(1);
			yield* Fiber.interrupt(first);
			expect(signals[0]?.aborted).toBe(false);
			yield* Fiber.interrupt(second);
			expect(signals[0]?.aborted).toBe(true);

			const third = yield* catalog.readCatalogFx().pipe(Effect.forkChild);
			const fourth = yield* catalog.readCatalogFx().pipe(Effect.forkChild);
			yield* Effect.yieldNow;
			expect(fetchFn).toHaveBeenCalledTimes(2);
			yield* Fiber.interrupt(third);
			expect(signals[1]?.aborted).toBe(false);
			yield* Deferred.succeed(
				response,
				Response.json({
					object: "list",
					data: [],
					has_more: false,
				}),
			);
			expect(yield* Fiber.join(fourth)).toEqual([]);
			expect(signals[1]?.aborted).toBe(false);
			expect(yield* catalog.readCatalogFx()).toEqual([]);
			expect(fetchFn).toHaveBeenCalledTimes(2);
		}),
);
