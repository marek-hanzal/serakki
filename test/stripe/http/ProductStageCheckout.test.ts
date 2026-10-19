import { randomUUID } from "node:crypto";
import { Effect, Result } from "effect";
import { expect, it, vi } from "vitest";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";
import { mini, publicKey } from "./MiniCheckout.test/fixture";

it("returns product-unavailable before Stripe for an unpriced development Product when a caller bypasses the Coming soon UI", async () => {
	vi.stubEnv("STRIPE_API_KEY", "fixture-private-stripe-key");
	vi.stubEnv("STRIPE_PUBLIC_KEY", publicKey);
	vi.stubEnv("APP_ENV", "fixture");
	vi.stubEnv(
		"SERAKKI_STRIPE_OFFERS",
		JSON.stringify([
			{
				...mini,
				stage: "development",
				prices: [],
			},
		]),
	);
	const fetchFn = vi.fn<typeof fetch>();
	vi.stubGlobal("fetch", fetchFn);
	const fixture = await createCloudFixtureFn({
		mockUserAdmission: true,
	});
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
		rows: [
			{
				customer: "cus_owner",
			},
		],
	});
	const input = {
		license: mini.license,
		currency: "eur" as const,
		attempt: randomUUID(),
	};
	const response = await fixture.invokeFn(fixture.stripe.stripeCheckoutFn, input);
	expect(response.status).toBe(409);
	expect(response.headers.get("cache-control")).toBe("no-store");
	const body = await response.text();
	expect(body).toBe("This product is coming soon.");
	expect(fetchFn).not.toHaveBeenCalled();
	const { createHttpStripeCheckoutFx } = await import("~/stripe/fx/createHttpStripeCheckoutFx");
	const result = await Effect.runPromise(
		createHttpStripeCheckoutFx(
			async () =>
				new Response(body, {
					status: response.status,
					headers: response.headers,
				}),
			input,
		).pipe(Effect.result),
	);
	expect(Result.isFailure(result) && result.failure.reason).toBe("product-unavailable");
});
