import { it } from "@effect/vitest";
import { Effect, Result } from "effect";
import { expect } from "vitest";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import {
	createFixtureFn,
	itemFn,
	paymentFn,
	productFn,
	sessionFn,
} from "./createStripeEntitlementSourceFx.test/fixture";

const createRefundFixtureFn = () => {
	const fixture = createFixtureFn();
	fixture.pages.set("/v1/checkout/sessions", [
		sessionFn("cs_0", {
			payment_status: "paid",
			amount_total: 2000,
			payment_intent: paymentFn("pi_0", {
				amount_refunded: 2000,
			}),
		}),
	]);
	fixture.pages.set("/v1/checkout/sessions/cs_0/line_items", [
		itemFn("li_0", "prod_0"),
	]);
	fixture.pages.set("/v1/products", [
		productFn("prod_0"),
	]);
	const first = {
		id: "re_0",
		object: "refund",
		charge: "ch_pi_0",
		currency: "eur",
		amount: 500,
		status: "succeeded",
	};
	const remainder = {
		...first,
		id: "re_1",
		amount: 1500,
		status: "pending",
	};
	fixture.pages.set("/v1/refunds", [
		first,
		remainder,
	]);
	return {
		...fixture,
		remainder,
	};
};

it.effect(
	"retains partial and unsettled refunds until successful refunds cover the full charge",
	() =>
		Effect.gen(function* () {
			const fixture = createRefundFixtureFn();
			const source = yield* createStripeEntitlementSourceFx({
				key: "fixture",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect((yield* source.readFx("cus_owner", () => Effect.void))[0]?.features).toEqual([
				"prod_0",
			]);
			fixture.remainder.status = "failed";
			expect((yield* source.readFx("cus_owner", () => Effect.void))[0]?.features).toEqual([
				"prod_0",
			]);
			fixture.remainder.status = "succeeded";
			expect((yield* source.readFx("cus_owner", () => Effect.void))[0]?.features).toEqual([]);
		}),
);

it.effect("rejects missing or foreign full-refund evidence instead of replacing ownership", () =>
	Effect.gen(function* () {
		for (const foreign of [
			false,
			true,
		]) {
			const fixture = createRefundFixtureFn();
			fixture.pages.set(
				"/v1/refunds",
				foreign
					? [
							{
								...fixture.remainder,
								charge: "ch_foreign",
								status: "succeeded",
							},
						]
					: [],
			);
			const source = yield* createStripeEntitlementSourceFx({
				key: "fixture",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			const result = yield* source.readFx("cus_owner", () => Effect.void).pipe(Effect.result);
			expect(Result.isFailure(result) && result.failure.reason).toBe("source");
		}
	}),
);

it.effect("propagates unavailable refund evidence without publishing partial ownership", () =>
	Effect.gen(function* () {
		const fixture = createRefundFixtureFn();
		const source = yield* createStripeEntitlementSourceFx({
			key: "fixture",
			environment: "dev",
			fetchFn: (input, init) => {
				const request = new Request(input, init);
				return new URL(request.url).pathname === "/v1/refunds"
					? Promise.resolve(
							new Response("private provider failure", {
								status: 503,
							}),
						)
					: fixture.fetchFn(request);
			},
		});
		const result = yield* source.readFx("cus_owner", () => Effect.void).pipe(Effect.result);
		expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
		expect(
			fixture.requests.some((request) => new URL(request.url).pathname === "/v1/products"),
		).toBe(false);
	}),
);
