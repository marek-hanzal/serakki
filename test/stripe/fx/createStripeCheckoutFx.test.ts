import { randomUUID } from "node:crypto";
import { it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createStripeCheckoutFx } from "~/stripe/fx/createStripeCheckoutFx";
import { createMiniStripeFixtureFn, mini } from "../http/MiniCheckout.test/fixture";

it.effect(
	"retries identical Checkout bytes and key, while isolating attempts, accounts and currency",
	() =>
		Effect.gen(function* () {
			const provider = createMiniStripeFixtureFn();
			const requests: Request[] = [];
			const checkout = yield* createStripeCheckoutFx({
				key: "private-fixture",
				environment: "dev",
				origin: "https://app.example.test",
				offers: JSON.stringify([
					mini,
				]),
				fetchFn: async (input, init) => {
					requests.push(new Request(input, init));
					if (requests.length === 1)
						return new Response(null, {
							status: 429,
						});
					return provider.fetchFn(input, init);
				},
			});
			const input = {
				license: "serakki-mini",
				currency: "eur",
				attempt: randomUUID(),
			} as const;
			const fiber = yield* Effect.forkChild(checkout.createFx("cus_owner", input));
			yield* TestClock.adjust("2 seconds");
			expect((yield* Fiber.join(fiber)).url).toBe(
				"https://checkout.stripe.com/c/pay/cs_mini",
			);
			expect(requests).toHaveLength(2);
			expect(yield* Effect.promise(() => requests[0]!.text())).toBe(
				yield* Effect.promise(() => requests[1]!.text()),
			);
			expect(requests[0]!.headers.get("idempotency-key")).toBe(
				requests[1]!.headers.get("idempotency-key"),
			);
			yield* checkout.createFx("cus_other", input);
			yield* checkout.createFx("cus_owner", {
				...input,
				currency: "usd",
			});
			yield* checkout.createFx("cus_owner", {
				...input,
				attempt: randomUUID(),
			});
			expect(
				new Set(
					[
						requests[1],
						requests[2],
						requests[3],
						requests[4],
					].map((request) => request!.headers.get("idempotency-key")),
				).size,
			).toBe(4);
		}),
);

it.effect(
	"fails before Stripe when Mini has no explicit zero offer or targets a paid or ambiguous product",
	() =>
		Effect.gen(function* () {
			let calls = 0;
			for (const offers of [
				[
					{
						...mini,
						prices: [],
					},
				],
				[
					{
						...mini,
						prices: mini.prices.map((price) => ({
							...price,
							amount: 2400,
						})),
					},
				],
				[
					mini,
					mini,
				],
				[
					{
						...mini,
						discount: {
							id: "coupon",
							name: "Free",
							percent: 100,
						},
					},
				],
			]) {
				const checkout = yield* createStripeCheckoutFx({
					key: "private-fixture",
					environment: "dev",
					origin: "https://app.example.test",
					offers: JSON.stringify(offers),
					fetchFn: async () => {
						calls++;
						return new Response();
					},
				});
				const result = yield* Effect.result(
					checkout.createFx("cus_owner", {
						license: "serakki-mini",
						currency: "eur",
						attempt: randomUUID(),
					}),
				);
				expect(result._tag).toBe("Failure");
			}
			expect(calls).toBe(0);
		}),
);

it.effect(
	"rejects mismatched or paid Sessions and redirect destinations outside Stripe Checkout",
	() =>
		Effect.gen(function* () {
			for (const override of [
				{
					customer: "cus_foreign",
				},
				{
					amount_total: 1,
				},
				{
					url: "https://checkout.stripe.com.evil.test/pay",
				},
				{
					url: "https://evil.test/pay",
				},
			]) {
				const checkout = yield* createStripeCheckoutFx({
					key: "private-fixture",
					environment: "dev",
					origin: "https://app.example.test",
					offers: JSON.stringify([
						mini,
					]),
					fetchFn: async () =>
						Response.json({
							id: "cs_mini",
							object: "checkout.session",
							customer: "cus_owner",
							mode: "payment",
							status: "open",
							currency: "eur",
							amount_total: 0,
							url: "https://checkout.stripe.com/c/pay/cs_mini",
							...override,
						}),
				});
				expect(
					(yield* Effect.result(
						checkout.createFx("cus_owner", {
							license: "serakki-mini",
							currency: "eur",
							attempt: randomUUID(),
						}),
					))._tag,
				).toBe("Failure");
			}
		}),
);
