import { createHash, randomUUID } from "node:crypto";
import { it } from "@effect/vitest";
import { Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import type { PurchaseContractDraftSchema } from "~/purchase-contract/schema/PurchaseContractDraftSchema";
import { StripeError } from "~/stripe/error/StripeError";
import { createStripeCheckoutFx } from "~/stripe/fx/createStripeCheckoutFx";
import {
	createMiniStripeFixtureFn,
	mini,
	publicKey,
	serakki,
} from "../http/MiniCheckout.test/fixture";

const policy = {
	consent:
		"I request immediate delivery and acknowledge the applicable withdrawal exception. Link rights remain unaffected.",
	termsUrl: "https://app.example.test/legal/terms",
	licenseUrl: "https://app.example.test/legal/license",
};

it.effect("retries identical Checkout bytes and key, while isolating attempts and accounts", () =>
	Effect.gen(function* () {
		const provider = createMiniStripeFixtureFn();
		const requests: Request[] = [];
		const checkout = yield* createStripeCheckoutFx({
			key: "private-fixture",
			publicKey,
			environment: "dev",
			origin: "https://app.example.test",
			policy: JSON.stringify(policy),
			prepareContractFx: () => Effect.void,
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
			attempt: randomUUID(),
		} as const;
		const fiber = yield* Effect.forkChild(checkout.createFx("cus_owner", input));
		yield* TestClock.adjust("2 seconds");
		yield* Fiber.join(fiber);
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
			attempt: randomUUID(),
		});
		expect(
			new Set(
				[
					requests[1],
					requests[2],
					requests[3],
				].map((request) => request!.headers.get("idempotency-key")),
			).size,
		).toBe(3);
	}),
);

it.effect("rejects unpriced offers before any Stripe request", () =>
	Effect.gen(function* () {
		for (const product of [
			mini,
			serakki,
		]) {
			const provider = createMiniStripeFixtureFn();
			const checkout = yield* createStripeCheckoutFx({
				key: "private-fixture",
				publicKey,
				environment: "dev",
				origin: "https://app.example.test",
				policy: JSON.stringify(policy),
				prepareContractFx: () => Effect.void,
				offers: JSON.stringify([
					{
						...product,
						price: null,
						discount: null,
					},
				]),
				fetchFn: provider.fetchFn,
			});
			const result = yield* Effect.result(
				checkout.createFx("cus_owner", {
					license: product.license,
					attempt: randomUUID(),
				}),
			);
			expect(Result.isFailure(result) && result.failure.reason).toBe("product-unavailable");
			expect(provider.requests).toHaveLength(0);
		}
	}),
);

it.effect(
	"admits construction but fails before Stripe for missing policy, paid Mini or ambiguous offers",
	() =>
		Effect.gen(function* () {
			let calls = 0;
			for (const { offers, configuredPolicy } of [
				{
					offers: [
						mini,
					],
					configuredPolicy: undefined,
				},
				{
					offers: [
						{
							...mini,
							price: {
								...mini.price,
								amount: 2400,
							},
						},
					],
					configuredPolicy: JSON.stringify(policy),
				},
				{
					offers: [
						mini,
						mini,
					],
					configuredPolicy: JSON.stringify(policy),
				},
			]) {
				const checkout = yield* createStripeCheckoutFx({
					key: "private-fixture",
					publicKey,
					environment: "dev",
					origin: "https://app.example.test",
					policy: configuredPolicy,
					prepareContractFx: () => Effect.void,
					offers: JSON.stringify(offers),
					fetchFn: async () => {
						calls++;
						return new Response();
					},
				});
				const result = yield* Effect.result(
					checkout.createFx("cus_owner", {
						license: "serakki-mini",
						attempt: randomUUID(),
					}),
				);
				expect(Result.isFailure(result) && result.failure.reason).toBe("configuration");
			}
			expect(calls).toBe(0);
		}),
);

it.effect("rejects foreign Customers, unexpected amounts and a non-EUR integration currency", () =>
	Effect.gen(function* () {
		for (const override of [
			{
				customer: "cus_foreign",
			},
			{
				amount_total: 1,
			},
			{
				currency: "usd",
			},
		]) {
			const checkout = yield* createStripeCheckoutFx({
				key: "private-fixture",
				publicKey,
				environment: "dev",
				origin: "https://app.example.test",
				policy: JSON.stringify(policy),
				prepareContractFx: () => Effect.void,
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
						adaptive_pricing: {
							enabled: false,
						},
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
			const result = yield* Effect.result(
				checkout.createFx("cus_owner", {
					license: "serakki-mini",
					attempt: randomUUID(),
				}),
			);
			expect(Result.isFailure(result) && result.failure.reason).toBe("source");
		}
	}),
);

it.effect(
	"requires admitted paid billing country and consent before Stripe, prefills the mapped Customer and leaves every final zero on Elements",
	() =>
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Each discount case shares one captured provider and contract history across rejection, checkout and payment-field assertions.
		Effect.gen(function* () {
			for (const { percent, amount } of [
				{
					percent: 0,
					amount: 2400,
				},
				{
					percent: 75,
					amount: 600,
				},
				{
					percent: 100,
					amount: 0,
				},
			]) {
				let fields = new URLSearchParams();
				let providerCalls = 0;
				const drafts: PurchaseContractDraftSchema.Type[] = [];
				const product = {
					...serakki,
					discount:
						percent === 0
							? null
							: {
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
					policy: JSON.stringify(policy),
					prepareContractFx: (draft) => Effect.sync(() => void drafts.push(draft)),
					fetchFn: async (input, init) => {
						providerCalls++;
						const request = new Request(input, init);
						const body = new URLSearchParams(await request.text());
						if (request.url.endsWith("/customers/cus_owner")) {
							expect(body.get("address[country]")).toBe("CZ");
							return Response.json({
								id: "cus_owner",
								address: {
									country: "CZ",
								},
							});
						}
						fields = body;
						return Response.json({
							id: "cs_serakki",
							object: "checkout.session",
							customer: "cus_owner",
							mode: "payment",
							status: "open",
							adaptive_pricing: {
								enabled: amount > 0,
							},
							presentment_details:
								amount > 0
									? {
											presentment_currency: "usd",
											presentment_amount: amount,
										}
									: null,
							currency: "eur",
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
							metadata:
								amount > 0
									? {
											serakki_consent: fields.get(
												"metadata[serakki_consent]",
											),
											serakki_consent_hash: fields.get(
												"metadata[serakki_consent_hash]",
											),
										}
									: {},
						});
					},
				});
				if (amount > 0) {
					for (const consent of [
						undefined,
						"outdated policy",
					])
						expect(
							Result.isFailure(
								yield* checkout
									.createFx("cus_owner", {
										license: "serakki",
										attempt: randomUUID(),
										consent,
									})
									.pipe(Effect.result),
							),
						).toBe(true);
					expect(providerCalls).toBe(0);
					for (const country of [
						undefined,
						"FJ",
					]) {
						const rejected = yield* Effect.result(
							checkout.createFx("cus_owner", {
								license: "serakki",
								attempt: randomUUID(),
								consent: policy.consent,
								country,
							}),
						);
						expect(Result.isFailure(rejected) && rejected.failure.reason).toBe(
							"country-unavailable",
						);
					}
					expect(providerCalls).toBe(0);
				}
				expect(
					yield* checkout.createFx("cus_owner", {
						license: "serakki",
						attempt: randomUUID(),
						consent: amount > 0 ? policy.consent : undefined,
						country: amount > 0 ? "CZ" : undefined,
					}),
				).toMatchObject({
					id: "cs_serakki",
					publicKey,
					ui: amount === 0 ? "elements" : "embedded_page",
				});
				expect(providerCalls).toBe(amount > 0 ? 2 : 1);
				expect(fields.get("line_items[0][price]")).toBe("price_serakki_eur");
				expect(fields.get("discounts[0][coupon]")).toBe(
					percent === 0 ? null : "coupon_selected",
				);
				expect(fields.get("managed_payments[enabled]")).toBe(String(amount > 0));
				expect(fields.get("currency")).toBe("eur");
				expect(fields.has("adaptive_pricing[enabled]")).toBe(false);
				expect(
					[
						...fields.keys(),
					].some(
						(key) =>
							key.startsWith("consent_collection[") || key.startsWith("custom_text["),
					),
				).toBe(false);
				const consent = amount > 0 ? policy.consent : null;
				expect(fields.get("metadata[serakki_consent]")).toBe(
					amount > 0 ? "accepted" : null,
				);
				expect(fields.get("metadata[serakki_consent_hash]")).toBe(
					consent === null ? null : createHash("sha256").update(consent).digest("hex"),
				);
				expect(fields.get("metadata[serakki_contract]")).toBe("prepared");
				expect(drafts).toEqual([
					{
						customer: "cus_owner",
						session: "cs_serakki",
						license: "serakki",
						name: product.name,
						description: "",
						subtotal: 2400,
						discount: 2400 - amount,
						promotion: product.discount?.name ?? null,
						consent,
						termsUrl: policy.termsUrl,
						licenseUrl: policy.licenseUrl,
					},
				]);
			}
		}),
);

it.effect("never exposes Checkout credentials when the purchase contract cannot be prepared", () =>
	Effect.gen(function* () {
		const provider = createMiniStripeFixtureFn();
		const failure = new StripeError({
			reason: "source",
		});
		const checkout = yield* createStripeCheckoutFx({
			key: "private-fixture",
			publicKey,
			environment: "dev",
			origin: "https://app.example.test",
			offers: JSON.stringify([
				mini,
			]),
			policy: JSON.stringify(policy),
			prepareContractFx: () => Effect.fail(failure),
			fetchFn: provider.fetchFn,
		});
		const result = yield* Effect.result(
			checkout.createFx("cus_owner", {
				license: "serakki-mini",
				attempt: randomUUID(),
			}),
		);
		expect(Result.isFailure(result) && result.failure).toBe(failure);
		expect(provider.requests).toHaveLength(1);
	}),
);
