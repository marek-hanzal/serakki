import { it } from "@effect/vitest";
import { Effect, Result } from "effect";

import { expect } from "vitest";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import { featureFn, paymentFn, sessionFn } from "./createStripeEntitlementSourceFx.test/fixture";
import { createFixtureFn } from "./readStripeEntitlementsFx.batch.test/fixture";

it.effect("grants an archived Product's native Features independently of the local catalogue", () =>
	Effect.gen(function* () {
		const fixture = createFixtureFn({
			purchases: 1,
			products: 1,
			items: 1,
		});
		fixture.sessions[0] = sessionFn("cs_0");
		fixture.products[0] = {
			id: "prod_0",
			object: "product",
			active: false,
			metadata: {
				license: "wrong code",
				environment: "other",
			},
		};
		const source = yield* createStripeEntitlementSourceFx({
			key: "fixture",
			environment: "dev",
			fetchFn: fixture.fetchFn,
		});
		const snapshot = yield* source.readFx("cus_owner", () => Effect.void);
		expect(
			snapshot.map(({ id, features }) => ({
				id,
				features,
			})),
		).toEqual([
			{
				id: "prod_0",
				features: [
					"prod_0",
				],
			},
		]);
	}),
);

it.effect(
	"retains partial refunds, excludes full cancellation refunds and lets another valid purchase win",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn({
				purchases: 5,
				products: 5,
			});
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
				fetchFn: (input, init) => {
					const request = new Request(input, init);
					if (new URL(request.url).pathname === "/v1/refunds")
						return Promise.resolve(
							Response.json({
								object: "list",
								data: [
									{
										id: "re_4",
										object: "refund",
										charge: "ch_pi_4",
										amount: 2000,
										currency: "eur",
										status: "succeeded",
									},
								],
								has_more: false,
							}),
						);
					return fixture.fetchFn(request);
				},
			});
			expect(
				(yield* source.readFx("cus_owner", () => Effect.void)).map(
					(outcome) => outcome.features,
				),
			).toEqual([
				[
					"prod_0",
				],
				[
					"prod_1",
				],
				[
					"prod_2",
				],
				[
					"prod_3",
				],
				[],
			]);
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
			expect(yield* source.readFx("cus_owner", () => Effect.void)).toEqual([
				{
					id: "prod_0",
					code: "prod_0",
					features: [
						"prod_0",
					],
				},
			]);
			for (const index of [
				0,
				1,
				2,
			])
				fixture.sessions[index] = sessionFn(`cs_${index}`, {
					payment_status: "unpaid",
				});
			expect((yield* source.readFx("cus_owner", () => Effect.void))[0]?.features).toEqual([
				"prod_0",
			]);
			fixture.sessions[3] = sessionFn("cs_3", {
				payment_status: "unpaid",
			});
			expect((yield* source.readFx("cus_owner", () => Effect.void))[0]?.features).toEqual([]);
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
			const snapshot = yield* source.readFx("cus_owner", () => Effect.void);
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
		}),
);

it.effect(
	"rejects failed Feature reads and duplicated Feature mappings instead of treating them as missing rights",
	() =>
		Effect.gen(function* () {
			for (const mode of [
				"unavailable",
				"duplicate",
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
						}
						return fixture.fetchFn(request);
					},
				});
				expect(
					Result.isFailure(
						yield* source.readFx("cus_owner", () => Effect.void).pipe(Effect.result),
					),
				).toBe(true);
			}
		}),
);
