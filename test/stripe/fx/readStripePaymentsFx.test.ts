import { it } from "@effect/vitest";
import { Effect, Result } from "effect";
import { expect } from "vitest";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import {
	createFixtureFn,
	paymentFn,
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
			const result = yield* catalog
				.readFx("cus_owner", () => Effect.void)
				.pipe(Effect.result);
			expect(Result.isFailure(result) && result.failure.reason).toBe("source");
		}
	}),
);
