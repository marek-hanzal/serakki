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

it.effect("refuses mismatched customer payment evidence and foreign sessions", () =>
	Effect.gen(function* () {
		for (const session of [
			sessionFn("cs_foreign", {
				customer: "cus_foreign",
			}),
			sessionFn("cs_wrong_payment", {
				payment_status: "paid",
				amount_total: 2000,
				payment_intent: {
					...paymentFn("pi_wrong"),
					customer: "cus_foreign",
				},
			}),
			sessionFn("cs_wrong_charge", {
				payment_status: "paid",
				amount_total: 2000,
				payment_intent: paymentFn("pi_wrong", {
					customer: "cus_foreign",
				}),
			}),
			sessionFn("cs_missing_payment", {
				payment_status: "paid",
				amount_total: 2000,
			}),
		]) {
			const fixture = createFixtureFn();
			fixture.pages.set("/v1/checkout/sessions", [
				session,
			]);
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			const result = yield* catalog.readFx("cus_owner").pipe(Effect.result);
			expect(Result.isFailure(result) && result.failure.reason).toBe("source");
		}
	}),
);

it.effect(
	"resolves unexpanded payment and charge evidence and rejects a mismatched product response",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn();
			fixture.pages.set("/v1/checkout/sessions", [
				sessionFn("cs_paid", {
					payment_status: "paid",
					amount_total: 2000,
					payment_intent: "pi_paid",
				}),
			]);
			fixture.objects.set("/v1/payment_intents/pi_paid", {
				...paymentFn("pi_paid"),
				latest_charge: "ch_paid",
			});
			fixture.objects.set("/v1/charges/ch_paid", {
				id: "ch_paid",
				object: "charge",
				customer: "cus_owner",
				paid: true,
				captured: true,
				status: "succeeded",
				amount_refunded: 0,
				disputed: false,
			});
			fixture.pages.set("/v1/checkout/sessions/cs_paid/line_items", [
				itemFn("li_game", "prod_game"),
			]);
			fixture.pages.set("/v1/products", [
				productFn("prod_game"),
			]);
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* catalog.readFx("cus_owner")).toEqual([
				{
					id: "prod_game",
					code: "prod_game",
					features: [
						"prod_game",
					],
				},
			]);
			fixture.pages.set("/v1/products", [
				productFn("prod_foreign"),
			]);
			const result = yield* catalog.readFx("cus_owner").pipe(Effect.result);
			expect(Result.isFailure(result) && result.failure.reason).toBe("source");
		}),
);
