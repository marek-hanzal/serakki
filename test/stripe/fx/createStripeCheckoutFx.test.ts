import { randomUUID } from "node:crypto";
import { it } from "@effect/vitest";
import { Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createStripeCheckoutFx } from "~/stripe/fx/createStripeCheckoutFx";
import {
	createMiniStripeFixtureFn,
	mini,
	publicKey,
	serakki,
} from "../http/MiniCheckout.test/fixture";

it.effect(
	"retries identical Checkout bytes and key, while isolating attempts, accounts and currency",
	() =>
		Effect.gen(function* () {
			const provider = createMiniStripeFixtureFn();
			const requests: Request[] = [];
			const checkout = yield* createStripeCheckoutFx({
				key: "private-fixture",
				publicKey,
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
			expect((yield* Fiber.join(fiber)).ui).toBe("elements");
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
	"rejects development offers before any Stripe request while early-access and released offers remain available",
	() =>
		Effect.gen(function* () {
			for (const product of [
				mini,
				serakki,
				{
					...serakki,
					prices: [],
					discount: null,
				},
			]) {
				const provider = createMiniStripeFixtureFn();
				const checkout = yield* createStripeCheckoutFx({
					key: "private-fixture",
					publicKey,
					environment: "dev",
					origin: "https://app.example.test",
					offers: JSON.stringify([
						{
							...product,
							stage: "development",
						},
					]),
					fetchFn: provider.fetchFn,
				});
				const result = yield* Effect.result(
					checkout.createFx("cus_owner", {
						license: product.license,
						currency: "eur",
						attempt: randomUUID(),
					}),
				);
				expect(Result.isFailure(result) && result.failure.reason).toBe(
					"product-unavailable",
				);
				expect(provider.requests).toHaveLength(0);
			}
			for (const stage of [
				"early-access",
				"released",
			]) {
				const provider = createMiniStripeFixtureFn();
				const checkout = yield* createStripeCheckoutFx({
					key: "private-fixture",
					publicKey,
					environment: "dev",
					origin: "https://app.example.test",
					offers: JSON.stringify([
						{
							...mini,
							stage,
						},
					]),
					fetchFn: provider.fetchFn,
				});
				expect(
					(yield* checkout.createFx("cus_owner", {
						license: mini.license,
						currency: "eur",
						attempt: randomUUID(),
					})).ui,
				).toBe("elements");
				expect(provider.requests).toHaveLength(1);
			}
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
			]) {
				const checkout = yield* createStripeCheckoutFx({
					key: "private-fixture",
					publicKey,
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
	"rejects foreign Customers and mismatched amount, UI, Managed Payments or client credentials",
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
					ui_mode: "embedded_page",
				},
				{
					managed_payments: {
						enabled: true,
					},
				},
			]) {
				const checkout = yield* createStripeCheckoutFx({
					key: "private-fixture",
					publicKey,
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
							amount_subtotal: 0,
							total_details: {
								amount_discount: 0,
							},
							ui_mode: "elements",
							managed_payments: {
								enabled: false,
							},
							client_secret: "cs_mini_secret_fixture",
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

it.effect(
	"uses the trusted Coupon for paid embedded Checkout and switches every final zero to Elements without Managed Payments",
	() =>
		Effect.gen(function* () {
			for (const percent of [
				75,
				100,
			]) {
				let fields = new URLSearchParams();
				const amount = percent === 100 ? 0 : 600;
				const product = {
					...serakki,
					stage: percent === 75 ? "early-access" : "released",
					discount: {
						id: "coupon_selected",
						name: "Selected offer",
						percent,
					},
				};
				const checkout = yield* createStripeCheckoutFx({
					key: "private-fixture",
					publicKey,
					environment: "dev",
					origin: "https://app.example.test",
					offers: JSON.stringify([
						product,
					]),
					fetchFn: async (input, init) => {
						fields = new URLSearchParams(await new Request(input, init).text());
						return Response.json({
							id: "cs_serakki",
							object: "checkout.session",
							customer: "cus_owner",
							mode: "payment",
							status: "open",
							currency: "usd",
							amount_subtotal: 2400,
							amount_total: amount,
							total_details: {
								amount_discount: 2400 - amount,
							},
							ui_mode: amount === 0 ? "elements" : "embedded_page",
							managed_payments: {
								enabled: amount > 0,
							},
							client_secret: "cs_serakki_secret_fixture",
						});
					},
				});
				expect(
					yield* checkout.createFx("cus_owner", {
						license: "serakki",
						currency: "usd",
						attempt: randomUUID(),
					}),
				).toMatchObject({
					id: "cs_serakki",
					publicKey,
					ui: amount === 0 ? "elements" : "embedded_page",
				});
				expect(fields.get("line_items[0][price]")).toBe("price_serakki_usd");
				expect(fields.get("discounts[0][coupon]")).toBe("coupon_selected");
				expect(fields.get("managed_payments[enabled]")).toBe(String(amount > 0));
				expect(fields.get("invoice_creation[enabled]")).toBe(amount === 0 ? "false" : null);
				expect(fields.get("success_url")).toBeNull();
				expect(fields.get("cancel_url")).toBeNull();
				if (amount === 0) {
					expect(
						[
							...fields.keys(),
						].some((key) => key.startsWith("branding_settings[")),
					).toBe(false);
					expect(fields.get("automatic_tax[enabled]")).toBe("false");
					expect(fields.get("return_url")).toBe(
						"https://app.example.test/my/serakki/home?checkout=complete",
					);
				} else {
					expect(fields.has("branding_settings[background_color]")).toBe(true);
					expect(fields.get("automatic_tax[enabled]")).toBeNull();
					expect(fields.get("redirect_on_completion")).toBe("never");
				}
			}
		}),
);
