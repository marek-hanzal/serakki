import { it } from "@effect/vitest";
import { Effect, Result } from "effect";
import { expect } from "vitest";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import { paymentFn, sessionFn } from "./createStripeEntitlementSourceFx.test/fixture";
import { createDisputeFixtureFn } from "./readStripeEntitlementsFx.disputes.test/fixture";

it.effect(
	"retains pending and won purchases, excludes only the lost purchase and preserves other account ownership",
	() =>
		Effect.gen(function* () {
			const fixture = createDisputeFixtureFn(
				[
					"under_review",
					"won",
					"lost",
				],
				4,
			);
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(
				(yield* catalog
					.readFx("cus_owner")
					.pipe(Effect.map((rows) => rows.filter((row) => row.features.length > 0)))).map(
					(entitlement) => entitlement.id,
				),
			).toEqual([
				"prod_0",
				"prod_1",
				"prod_3",
			]);
			const requested = fixture.requests.map((request) => new URL(request.url));
			expect(
				requested
					.filter((url) => url.pathname === "/v1/disputes")
					.map((url) => url.searchParams.get("charge")),
			).toEqual([
				"ch_pi_0",
				"ch_pi_1",
				"ch_pi_2",
			]);
			const products = requested.find((url) => url.pathname === "/v1/products");
			expect(
				products &&
					[
						...products.searchParams,
					]
						.filter(([name]) => name.startsWith("ids["))
						.map(([, id]) => id),
			).toEqual([
				"prod_0",
				"prod_1",
				"prod_2",
				"prod_3",
			]);
		}),
);

it.effect(
	"keeps batching and adds only the current charge-bound dispute pages to HTTP request counts",
	() =>
		Effect.gen(function* () {
			for (const scenario of [
				{
					statuses: [],
					purchases: 10,
					calls: 2,
					licenses: 10,
				},
				{
					statuses: [
						"under_review",
					],
					purchases: 10,
					calls: 3,
					licenses: 10,
				},
				{
					statuses: [
						"won",
					],
					purchases: 10,
					calls: 3,
					licenses: 10,
				},
				{
					statuses: [
						"lost",
					],
					purchases: 10,
					calls: 3,
					licenses: 9,
				},
				{
					statuses: [
						"under_review",
						"under_review",
						"under_review",
					],
					purchases: 10,
					calls: 5,
					licenses: 10,
				},
				{
					statuses: [
						"lost",
					],
					purchases: 1,
					calls: 2,
					licenses: 0,
				},
			]) {
				const fixture = createDisputeFixtureFn(scenario.statuses, scenario.purchases);
				const catalog = yield* createStripeEntitlementSourceFx({
					key: "fixture-key",
					environment: "dev",
					fetchFn: fixture.fetchFn,
				});
				expect(
					yield* catalog
						.readFx("cus_owner")
						.pipe(Effect.map((rows) => rows.filter((row) => row.features.length > 0))),
				).toHaveLength(scenario.licenses);
				expect(fixture.requests).toHaveLength(
					2 + scenario.purchases + scenario.statuses.length,
				);
			}
		}),
);

it.effect(
	"reads later dispute pages before granting and restores a purchase after its lost outcome changes to won",
	() =>
		Effect.gen(function* () {
			const fixture = createDisputeFixtureFn([
				"lost",
			]);
			const lost = {
				id: "du_final",
				object: "dispute",
				charge: "ch_pi_0",
				status: "lost",
			};
			fixture.disputes.set("ch_pi_0", [
				{
					...lost,
					id: "du_earlier",
					status: "won",
				},
				lost,
			]);
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(
				yield* catalog
					.readFx("cus_owner")
					.pipe(Effect.map((rows) => rows.filter((row) => row.features.length > 0))),
			).toEqual([]);
			expect(fixture.requests).toHaveLength(5);
			expect(new URL(fixture.requests[2].url).searchParams.get("starting_after")).toBe(
				"du_earlier",
			);
			fixture.disputes.set("ch_pi_0", [
				{
					...lost,
					id: "du_earlier",
					status: "won",
				},
				{
					...lost,
					status: "won",
				},
			]);
			fixture.requests.length = 0;
			expect(
				(yield* catalog
					.readFx("cus_owner")
					.pipe(Effect.map((rows) => rows.filter((row) => row.features.length > 0)))).map(
					(entitlement) => entitlement.id,
				),
			).toEqual([
				"prod_0",
			]);
			expect(fixture.requests).toHaveLength(5);
		}),
);

it.effect(
	"excludes refunded charges before dispute I/O while zero-cost orders remain eligible",
	() =>
		Effect.gen(function* () {
			const fixture = createDisputeFixtureFn(
				[
					"under_review",
				],
				2,
			);
			fixture.sessions[0] = sessionFn("cs_0", {
				payment_status: "paid",
				amount_total: 2000,
				payment_intent: paymentFn("pi_0", {
					disputed: true,
					amount_refunded: 1,
				}),
			});
			fixture.sessions[1] = sessionFn("cs_1");
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(
				(yield* catalog
					.readFx("cus_owner")
					.pipe(Effect.map((rows) => rows.filter((row) => row.features.length > 0)))).map(
					(entitlement) => entitlement.id,
				),
			).toEqual([
				"prod_1",
			]);
			expect(fixture.requests).toHaveLength(4);
			expect(
				fixture.requests.some(
					(request) => new URL(request.url).pathname === "/v1/disputes",
				),
			).toBe(false);
		}),
);

it.effect(
	"fails closed instead of issuing ownership from missing or foreign dispute evidence",
	() =>
		Effect.gen(function* () {
			for (const values of [
				[],
				[
					{
						id: "du_foreign",
						object: "dispute",
						charge: "ch_foreign",
						status: "lost",
					},
				],
			]) {
				const fixture = createDisputeFixtureFn([
					"under_review",
				]);
				fixture.disputes.set("ch_pi_0", values);
				const catalog = yield* createStripeEntitlementSourceFx({
					key: "fixture-key",
					environment: "dev",
					fetchFn: fixture.fetchFn,
				});
				const result = yield* catalog
					.readFx("cus_owner")
					.pipe(Effect.map((rows) => rows.filter((row) => row.features.length > 0)))
					.pipe(Effect.result);
				expect(Result.isFailure(result) && result.failure.reason).toBe("source");
				expect(fixture.requests).toHaveLength(2);
			}
		}),
);

it.effect("propagates an unavailable dispute provider without publishing partial ownership", () =>
	Effect.gen(function* () {
		const fixture = createDisputeFixtureFn([
			"under_review",
		]);
		const fetchFn: typeof fetch = (input, init) => {
			const request = new Request(input, init);
			return new URL(request.url).pathname === "/v1/disputes"
				? Promise.resolve(
						new Response("private provider failure", {
							status: 503,
						}),
					)
				: fixture.fetchFn(request);
		};
		const catalog = yield* createStripeEntitlementSourceFx({
			key: "fixture-key",
			environment: "dev",
			fetchFn,
		});
		const result = yield* catalog
			.readFx("cus_owner")
			.pipe(Effect.map((rows) => rows.filter((row) => row.features.length > 0)))
			.pipe(Effect.result);
		expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
		expect(
			fixture.requests.some((request) => new URL(request.url).pathname === "/v1/products"),
		).toBe(false);
	}),
);
