import { it } from "@effect/vitest";
import { Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createStripeCatalogFx } from "~/stripe/fx/createStripeCatalogFx";
import { createFixtureFn, productFn } from "./createStripeCatalogFx.test/fixture";

it.effect(
	"reads every catalogue page, isolates managed products and refreshes the admitted catalogue after fifteen minutes",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn();
			fixture.pages.set("/v1/products", [
				productFn("prod_public", {
					license: "mini",
					type: "public",
					pack: "mini",
				}),
				productFn("prod_foreign", {
					environment: "prod",
				}),
				{
					id: "prod_unmanaged",
					object: "product",
					metadata: {},
				},
				productFn("prod_studio", {
					license: "studio",
					kind: "service",
				}),
			]);
			const catalog = yield* createStripeCatalogFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(fixture.requests).toHaveLength(0);
			expect(yield* catalog.readCatalogFx()).toEqual([
				{
					id: "prod_public",
					license: "mini",
					name: "prod_public",
					type: "public",
					kind: "serapack",
					pack: "mini",
				},
				{
					id: "prod_studio",
					license: "studio",
					name: "prod_studio",
					type: "premium",
					kind: "service",
				},
			]);
			expect(fixture.requests).toHaveLength(4);
			for (const request of fixture.requests) {
				expect(new URL(request.url).origin).toBe("https://api.stripe.com");
				expect(new URL(request.url).searchParams.get("active")).toBe("true");
				expect(request.headers.get("Authorization")).toBe("Bearer fixture-key");
				expect(request.headers.get("Stripe-Version")).toBe("2026-09-30.endive");
				expect(request.redirect).toBe("error");
			}
			fixture.pages.set("/v1/products", [
				productFn("prod_added"),
			]);
			yield* TestClock.adjust(15 * 60 * 1_000 - 1);
			expect((yield* catalog.readCatalogFx()).map((product) => product.id)).toEqual([
				"prod_public",
				"prod_studio",
			]);
			expect(fixture.requests).toHaveLength(4);
			yield* TestClock.adjust(1);
			expect((yield* catalog.readCatalogFx()).map((product) => product.id)).toEqual([
				"prod_added",
			]);
			expect(fixture.requests).toHaveLength(5);
		}),
);

it.effect(
	"rejects malformed managed offers and ambiguous license identities instead of publishing a partial catalogue",
	() =>
		Effect.gen(function* () {
			for (const values of [
				[
					productFn("prod_service", {
						kind: "service",
						pack: "unexpected",
					}),
				],
				[
					productFn("prod_game", {
						pack: "",
					}),
				],
				[
					productFn("prod_one", {
						license: "game",
					}),
					productFn("prod_two", {
						license: "game",
					}),
				],
			]) {
				const fixture = createFixtureFn();
				fixture.pages.set("/v1/products", values);
				const catalog = yield* createStripeCatalogFx({
					key: "fixture-key",
					environment: "dev",
					fetchFn: fixture.fetchFn,
				});
				const result = yield* catalog.readCatalogFx().pipe(Effect.result);
				expect(Result.isFailure(result) && result.failure.reason).toBe("source");
			}
		}),
);

it.effect("missing configuration fails only reads and never contacts Stripe", () =>
	Effect.gen(function* () {
		for (const configuration of [
			{
				environment: "dev",
			},
			{
				key: "fixture-key",
				environment: "",
			},
		]) {
			const fixture = createFixtureFn();
			const catalog = yield* createStripeCatalogFx({
				...configuration,
				fetchFn: fixture.fetchFn,
			});
			const result = yield* catalog.readCatalogFx().pipe(Effect.result);
			expect(Result.isFailure(result) && result.failure.reason).toBe("configuration");
			expect(fixture.requests).toHaveLength(0);
		}
	}),
);

it.effect(
	"provider errors and broken pagination fail explicitly without serializing provider bodies or request secrets",
	() =>
		Effect.gen(function* () {
			for (const responseFn of [
				() =>
					Response.json(
						{
							secret: "fixture-secret",
						},
						{
							status: 403,
						},
					),
				() =>
					Response.json({
						object: "list",
						data: [],
						has_more: true,
					}),
				() =>
					Response.json({
						object: "list",
						data: [
							productFn("prod_loop"),
						],
						has_more: true,
					}),
			]) {
				const fetchFn: typeof fetch = async () => responseFn();
				const catalog = yield* createStripeCatalogFx({
					key: "fixture-secret",
					environment: "dev",
					fetchFn,
				});
				const result = yield* catalog.readCatalogFx().pipe(Effect.result);
				expect(Result.isFailure(result)).toBe(true);
				if (Result.isFailure(result))
					expect(JSON.stringify(result.failure)).not.toContain("fixture-secret");
			}
		}),
);

it.effect("interrupts a pending native fetch and bounds the complete read lifetime", () =>
	Effect.gen(function* () {
		let signal: AbortSignal | undefined;
		const fetchFn: typeof fetch = (_input, init) => {
			signal = init?.signal ?? undefined;
			return new Promise((_resolve, reject) =>
				signal?.addEventListener("abort", () => reject(new Error("aborted")), {
					once: true,
				}),
			);
		};
		const catalog = yield* createStripeCatalogFx({
			key: "fixture-key",
			environment: "dev",
			fetchFn,
		});
		const interrupted = yield* catalog.readCatalogFx().pipe(Effect.forkChild);
		yield* Effect.yieldNow;
		yield* Fiber.interrupt(interrupted);
		expect(signal?.aborted).toBe(true);
		const timed = yield* catalog.readCatalogFx().pipe(Effect.result, Effect.forkChild);
		yield* TestClock.adjust(15_000);
		const result = yield* Fiber.join(timed);
		expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
		expect(signal?.aborted).toBe(true);
	}),
);
