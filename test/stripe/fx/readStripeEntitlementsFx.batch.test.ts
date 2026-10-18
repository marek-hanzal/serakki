import { it } from "@effect/vitest";
import { Effect, Result } from "effect";
import { expect } from "vitest";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import { productFn } from "./createStripeEntitlementSourceFx.test/fixture";
import { createFixtureFn } from "./readStripeEntitlementsFx.batch.test/fixture";

it.effect("bounds ownership HTTP reads by list pages rather than the number of purchases", () =>
	Effect.gen(function* () {
		for (const [purchases, calls] of [
			[
				0,
				1,
			],
			[
				1,
				2,
			],
			[
				10,
				2,
			],
			[
				50,
				2,
			],
			[
				101,
				3,
			],
		]) {
			const fixture = createFixtureFn({
				purchases,
			});
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			const licenses = yield* catalog.readFx("cus_owner");
			expect(licenses.map((row) => row.id)).toEqual(
				purchases === 0
					? []
					: [
							"prod_0",
						],
			);
			expect(fixture.requests).toHaveLength(calls + (purchases === 0 ? 0 : 1));
			for (const request of fixture.requests) {
				const url = new URL(request.url);
				if (url.pathname !== "/v1/checkout/sessions") continue;
				expect(url.searchParams.get("customer")).toBe("cus_owner");
				expect(url.searchParams.get("status")).toBe("complete");
				expect(url.searchParams.get("expand[0]")).toBe("data.payment_intent.latest_charge");
				expect(url.searchParams.get("expand[1]")).toBe("data.line_items");
			}
		}
	}),
);

it.effect(
	"batches every unique historical Product in sets of at most 100 without active filtering or cursors",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn({
				purchases: 101,
				products: 101,
			});
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* catalog.readFx("cus_owner")).toHaveLength(101);
			expect(fixture.requests).toHaveLength(105);
			const batches = fixture.requests
				.map((request) => new URL(request.url))
				.filter((url) => url.pathname === "/v1/products");
			expect(
				batches.map(
					(url) =>
						[
							...url.searchParams,
						].filter(([name]) => name.startsWith("ids[")).length,
				),
			).toEqual([
				100,
				1,
			]);
			expect(
				batches.every(
					(url) =>
						!url.searchParams.has("active") && !url.searchParams.has("starting_after"),
				),
			).toBe(true);
		}),
);

it.effect(
	"continues truncated inline items after their last ID and retains every purchased Product",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn({
				purchases: 1,
				products: 12,
				items: 12,
				inline: 2,
			});
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			const licenses = yield* catalog.readFx("cus_owner");
			expect(licenses.map((license) => license.id)).toEqual(
				fixture.products.map((product) => product.id),
			);
			expect(fixture.requests).toHaveLength(15);
			const remainder = new URL(fixture.requests[1].url);
			expect(remainder.pathname).toBe("/v1/checkout/sessions/cs_0/line_items");
			expect(remainder.searchParams.get("starting_after")).toBe("li_0_1");
		}),
);

it.effect(
	"rejects an empty truncated expansion and a continuation that repeats its initial cursor",
	() =>
		Effect.gen(function* () {
			for (const inline of [
				0,
				1,
			]) {
				const fixture = createFixtureFn({
					purchases: 1,
					items: 2,
					inline,
				});
				const fetchFn: typeof fetch = (input, init) => {
					const url = new URL(input instanceof Request ? input.url : String(input));
					return url.pathname.endsWith("/line_items")
						? Promise.resolve(
								Response.json({
									object: "list",
									data: [
										{
											id: "li_0_0",
										},
									],
									has_more: true,
								}),
							)
						: fixture.fetchFn(input, init);
				};
				const catalog = yield* createStripeEntitlementSourceFx({
					key: "fixture-key",
					environment: "dev",
					fetchFn,
				});
				const result = yield* catalog.readFx("cus_owner").pipe(Effect.result);
				expect(Result.isFailure(result) && result.failure.reason).toBe("source");
			}
		}),
);

it.effect(
	"fails closed when a Product batch is missing an ID, duplicates an ID, includes a foreign ID or is truncated",
	() =>
		Effect.gen(function* () {
			for (const response of [
				{
					data: [
						productFn("prod_0"),
					],
					has_more: false,
				},
				{
					data: [
						productFn("prod_0"),
						productFn("prod_0"),
					],
					has_more: false,
				},
				{
					data: [
						productFn("prod_0"),
						productFn("prod_foreign"),
					],
					has_more: false,
				},
				{
					data: [
						productFn("prod_0"),
						productFn("prod_1"),
					],
					has_more: true,
				},
			]) {
				const fixture = createFixtureFn({
					purchases: 2,
					products: 2,
				});
				const fetchFn: typeof fetch = (input, init) => {
					const url = new URL(input instanceof Request ? input.url : String(input));
					return url.pathname === "/v1/products"
						? Promise.resolve(
								Response.json({
									object: "list",
									...response,
								}),
							)
						: fixture.fetchFn(input, init);
				};
				const catalog = yield* createStripeEntitlementSourceFx({
					key: "fixture-key",
					environment: "dev",
					fetchFn,
				});
				const result = yield* catalog.readFx("cus_owner").pipe(Effect.result);
				expect(Result.isFailure(result) && result.failure.reason).toBe("source");
			}
		}),
);

it.effect(
	"joins reordered Product responses by exact identity and deduplicates repeated line items",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn({
				purchases: 1,
				products: 2,
				items: 4,
			});
			fixture.products.reverse();
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect((yield* catalog.readFx("cus_owner")).map((license) => license.id)).toEqual([
				"prod_0",
				"prod_1",
			]);
			expect(fixture.requests).toHaveLength(4);
		}),
);
