import { it } from "@effect/vitest";
import { Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import { featureFn, paymentFn, sessionFn } from "./createStripeEntitlementSourceFx.test/fixture";
import { createFixtureFn } from "./readStripeEntitlementsFx.batch.test/fixture";
import { createDisputeFixtureFn } from "./readStripeEntitlementsFx.disputes.test/fixture";

it.effect(
	"records unknown Products and codes independently of the local catalogue, including Products with no Features",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn({
				purchases: 1,
				products: 3,
				items: 3,
			});
			fixture.sessions[0] = sessionFn("cs_0");
			fixture.products[0] = {
				id: "prod_0",
				object: "product",
				metadata: {
					license: "serakki-mini",
				},
			};
			fixture.products[1] = {
				id: "prod_1",
				object: "product",
				active: false,
				metadata: {
					license: "wrong code",
					environment: "other",
				},
			};
			fixture.products[2] = {
				id: "prod_2",
				object: "product",
				metadata: {},
			};
			fixture.features.set("prod_2", []);
			const source = yield* createStripeEntitlementSourceFx({
				key: "fixture",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* source.readFx("cus_owner")).toEqual([
				{
					id: "prod_0",
					code: "serakki-mini",
					features: [
						"prod_0",
					],
				},
				{
					id: "prod_1",
					code: "wrong code",
					features: [
						"prod_1",
					],
				},
				{
					id: "prod_2",
					code: "unknown",
					features: [],
				},
			]);
			expect(fixture.requests).toHaveLength(5);
		}),
);

it.effect(
	"retains refunded and lost Products without grants, permits open disputes and lets a clean second purchase win",
	() =>
		Effect.gen(function* () {
			const fixture = createDisputeFixtureFn(
				[
					"under_review",
					"won",
					"lost",
				],
				5,
			);
			for (const index of [
				3,
				4,
			])
				fixture.sessions[index] = sessionFn(`cs_${index}`, {
					payment_status: "paid",
					amount_total: 2000,
					payment_intent: paymentFn(`pi_${index}`, {
						amount_refunded: index === 3 ? 1 : 2000,
					}),
				});
			const source = yield* createStripeEntitlementSourceFx({
				key: "fixture",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect((yield* source.readFx("cus_owner")).map((outcome) => outcome.features)).toEqual([
				[
					"prod_0",
				],
				[
					"prod_1",
				],
				[],
				[],
				[],
			]);
			expect(fixture.requests).toHaveLength(10);
			for (let index = 0; index < 5; index++)
				fixture.items.set(`cs_${index}`, [
					{
						id: `li_${index}`,
						quantity: 1,
						price: {
							product: "prod_0",
						},
					},
				]);
			expect(yield* source.readFx("cus_owner")).toEqual([
				{
					id: "prod_0",
					code: "prod_0",
					features: [
						"prod_0",
					],
				},
			]);
			fixture.sessions[1] = sessionFn("cs_1", {
				payment_status: "unpaid",
			});
			expect((yield* source.readFx("cus_owner"))[0]?.features).toEqual([
				"prod_0",
			]);
			fixture.disputes.set("ch_pi_0", [
				{
					id: "du_0",
					object: "dispute",
					charge: "ch_pi_0",
					status: "lost",
				},
			]);
			expect((yield* source.readFx("cus_owner"))[0]?.features).toEqual([]);
		}),
);

it.effect("completes paginated purchase, item and Product batches before returning outcomes", () =>
	Effect.gen(function* () {
		for (const props of [
			{
				purchases: 101,
				products: 101,
				calls: 4,
				outcomes: 101,
			},
			{
				purchases: 1,
				products: 12,
				items: 12,
				inline: 2,
				calls: 3,
				outcomes: 12,
			},
		]) {
			const fixture = createFixtureFn(props);
			const source = yield* createStripeEntitlementSourceFx({
				key: "fixture",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* source.readFx("cus_owner")).toHaveLength(props.outcomes);
			expect(fixture.requests).toHaveLength(props.calls + props.products);
		}
	}),
);

it.effect(
	"rejects foreign Customer and missing Product evidence rather than returning a partial observation",
	() =>
		Effect.gen(function* () {
			for (const failure of [
				"customer",
				"product",
			]) {
				const fixture = createFixtureFn({
					purchases: 1,
				});
				if (failure === "customer")
					fixture.sessions[0] = sessionFn("cs_0", {
						customer: "cus_foreign",
					});
				else fixture.products.length = 0;
				const source = yield* createStripeEntitlementSourceFx({
					key: "fixture",
					environment: "dev",
					fetchFn: fixture.fetchFn,
				});
				const result = yield* source.readFx("cus_owner").pipe(Effect.result);
				expect(Result.isFailure(result) && result.failure.reason).toBe("source");
			}
		}),
);

it.effect(
	"bounds a fresh observation and aborts its HTTP read before a future Customer lock can remain stuck",
	() =>
		Effect.gen(function* () {
			let signal: AbortSignal | undefined;
			const fetchFn: typeof fetch = (_input, init) => {
				signal = init?.signal ?? undefined;
				return new Promise((_resolveFn, rejectFn) =>
					signal?.addEventListener("abort", () => rejectFn(new Error("aborted")), {
						once: true,
					}),
				);
			};
			const source = yield* createStripeEntitlementSourceFx({
				key: "fixture",
				environment: "dev",
				fetchFn,
			});
			const pending = yield* source.readFx("cus_owner").pipe(Effect.result, Effect.forkChild);
			yield* TestClock.adjust(15_000);
			const result = yield* Fiber.join(pending);
			expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
			expect(signal?.aborted).toBe(true);
		}),
);

it.effect(
	"preserves each Product's native Feature keys and completes Feature pagination before issuing a snapshot",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn({
				purchases: 1,
				products: 2,
				items: 2,
			});
			fixture.features.set(
				"prod_0",
				Array.from(
					{
						length: 101,
					},
					(_, index) => featureFn(`capability-${index}`),
				),
			);
			fixture.features.set("prod_1", [
				featureFn("capability-0"),
				featureFn("archived", false),
			]);
			const source = yield* createStripeEntitlementSourceFx({
				key: "fixture",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			const snapshot = yield* source.readFx("cus_owner");
			expect(snapshot).toHaveLength(2);
			expect(snapshot[0]?.features).toHaveLength(101);
			expect(snapshot[1]?.features).toEqual([
				"capability-0",
			]);
			expect(
				snapshot
					.filter((row) => row.features.includes("capability-0"))
					.map((row) => row.id),
			).toEqual([
				"prod_0",
				"prod_1",
			]);
			expect(
				fixture.requests.filter((request) =>
					new URL(request.url).pathname.endsWith("/features"),
				),
			).toHaveLength(3);
		}),
);

it.effect(
	"rejects incomplete or duplicated Feature mappings instead of treating a failed read as missing rights",
	() =>
		Effect.gen(function* () {
			for (const mode of [
				"unavailable",
				"duplicate",
				"malformed",
			]) {
				const fixture = createFixtureFn({
					purchases: 1,
				});
				if (mode === "duplicate")
					fixture.features.set("prod_0", [
						featureFn("studio"),
						featureFn("studio"),
					]);
				const source = yield* createStripeEntitlementSourceFx({
					key: "fixture",
					environment: "dev",
					fetchFn: (input, init) => {
						const request = new Request(input, init);
						if (new URL(request.url).pathname.endsWith("/features")) {
							if (mode === "unavailable")
								return Promise.resolve(
									new Response("private", {
										status: 503,
									}),
								);
							if (mode === "malformed")
								return Promise.resolve(
									Response.json({
										object: "list",
										data: [
											{
												id: "broken",
											},
										],
										has_more: false,
									}),
								);
						}
						return fixture.fetchFn(request);
					},
				});
				expect(
					Result.isFailure(yield* source.readFx("cus_owner").pipe(Effect.result)),
				).toBe(true);
			}
		}),
);
