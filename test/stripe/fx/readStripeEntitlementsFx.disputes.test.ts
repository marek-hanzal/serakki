import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vitest";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import { paymentFn, sessionFn } from "./createStripeEntitlementSourceFx.test/fixture";
import { createFixtureFn } from "./readStripeEntitlementsFx.batch.test/fixture";

it.effect("retains disputed purchases without making dispute outcomes an access dependency", () =>
	Effect.gen(function* () {
		const fixture = createFixtureFn({
			purchases: 1,
		});
		fixture.sessions[0] = sessionFn("cs_0", {
			payment_status: "paid",
			amount_total: 2000,
			payment_intent: paymentFn("pi_0", {
				disputed: true,
			}),
		});
		// This fixture has no dispute endpoint: the former status-dependent reader fails here.
		const source = yield* createStripeEntitlementSourceFx({
			key: "fixture",
			environment: "dev",
			fetchFn: fixture.fetchFn,
		});
		expect((yield* source.readFx("cus_owner", () => Effect.void))[0]?.features).toEqual([
			"prod_0",
		]);
		expect(
			fixture.requests.some((request) => new URL(request.url).pathname === "/v1/disputes"),
		).toBe(false);
	}),
);
