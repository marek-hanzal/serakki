import { createHash } from "node:crypto";
import { it } from "@effect/vitest";
import { Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { PurchaseContractDocuments } from "~/purchase-contract/constant/PurchaseContractDocuments";
import type { PurchaseContractOrderSchema } from "~/purchase-contract/schema/PurchaseContractOrderSchema";
import { StripeError } from "~/stripe/error/StripeError";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import {
	createFixtureFn,
	itemFn,
	paymentFn,
	productFn,
	sessionFn,
} from "./createStripeEntitlementSourceFx.test/fixture";

it.effect(
	"provider errors and broken pagination fail explicitly without serializing provider bodies or request secrets",
	() =>
		Effect.gen(function* () {
			for (const responseFn of [
				() =>
					Response.json(
						{
							secret: "fixture-secret",
						},
						{
							status: 403,
						},
					),
				() =>
					Response.json({
						object: "list",
						data: [],
						has_more: true,
					}),
				() =>
					Response.json({
						object: "list",
						data: [
							sessionFn("cs_loop"),
						],
						has_more: true,
					}),
			]) {
				const fetchFn: typeof fetch = async () => responseFn();
				const catalog = yield* createStripeEntitlementSourceFx({
					key: "fixture-secret",
					environment: "dev",
					fetchFn,
				});
				const result = yield* catalog
					.readFx("cus_owner", () => Effect.void)
					.pipe(Effect.result);
				expect(Result.isFailure(result)).toBe(true);
				if (Result.isFailure(result))
					expect(JSON.stringify(result.failure)).not.toContain("fixture-secret");
			}
		}),
);

it.effect("interrupts a pending native fetch and bounds the complete read lifetime", () =>
	Effect.gen(function* () {
		let signal: AbortSignal | undefined;
		const fetchFn: typeof fetch = (_input, init) => {
			signal = init?.signal ?? undefined;
			return new Promise((_resolve, reject) =>
				signal?.addEventListener("abort", () => reject(new Error("aborted")), {
					once: true,
				}),
			);
		};
		const catalog = yield* createStripeEntitlementSourceFx({
			key: "fixture-key",
			environment: "dev",
			fetchFn,
		});
		const interrupted = yield* catalog
			.readFx("cus_owner", () => Effect.void)
			.pipe(Effect.forkChild);
		yield* Effect.yieldNow;
		yield* Fiber.interrupt(interrupted);
		expect(signal?.aborted).toBe(true);
		const timed = yield* catalog
			.readFx("cus_owner", () => Effect.void)
			.pipe(Effect.result, Effect.forkChild);
		yield* TestClock.adjust(15_000);
		const result = yield* Fiber.join(timed);
		expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
		expect(signal?.aborted).toBe(true);
	}),
);

it.effect(
	"withholds the snapshot until prepared purchases are confirmed without inventing historical consent",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn();
			const prepared = [
				2400,
				0,
			].map((subtotal) => {
				const id = subtotal === 0 ? "cs_free" : "cs_paid";
				const tax = subtotal === 0 ? 0 : 504;
				return sessionFn(id, {
					created: 1_700_000_000,
					currency: "eur",
					amount_subtotal: subtotal,
					amount_total: subtotal + tax,
					total_details: {
						amount_discount: 0,
						amount_tax: tax,
					},
					customer_details: {
						email: "player@example.test",
					},
					payment_status: subtotal === 0 ? "no_payment_required" : "paid",
					payment_intent:
						subtotal === 0
							? null
							: paymentFn("pi_paid", {
									amount: subtotal + tax,
								}),
					metadata: {
						serakki_contract: "prepared",
						serakki_contract_documents: PurchaseContractDocuments.hash,
						...(subtotal === 0
							? {}
							: {
									serakki_consent: "accepted",
									serakki_consent_hash: createHash("sha256")
										.update("Exact accepted text")
										.digest("hex"),
								}),
					},
					line_items: {
						object: "list",
						data: [
							itemFn(`li_${id}`, "prod_serakki"),
						],
						has_more: false,
					},
				});
			});
			fixture.pages.set("/v1/checkout/sessions", [
				...prepared,
				sessionFn("cs_historical", {
					line_items: {
						object: "list",
						data: [
							itemFn("li_historical", "prod_serakki"),
						],
						has_more: false,
					},
				}),
				sessionFn("cs_unrelated", {
					mode: "setup",
					metadata: {
						serakki_contract: "prepared",
					},
				}),
			]);
			fixture.pages.set("/v1/products", [
				productFn("prod_serakki"),
			]);
			const source = yield* createStripeEntitlementSourceFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			const failure = new StripeError({
				reason: "unavailable",
			});
			const confirmed: PurchaseContractOrderSchema.Type[] = [];
			let unavailable = true;
			const confirmPurchaseFx = (order: PurchaseContractOrderSchema.Type) =>
				unavailable ? Effect.fail(failure) : Effect.sync(() => void confirmed.push(order));
			const failed = yield* source.readFx("cus_owner", confirmPurchaseFx).pipe(Effect.result);
			expect(Result.isFailure(failed) && failed.failure).toBe(failure);
			expect(confirmed).toEqual([]);
			unavailable = false;
			for (let attempt = 0; attempt < 2; attempt++)
				expect(yield* source.readFx("cus_owner", confirmPurchaseFx)).toEqual([
					{
						id: "prod_serakki",
						code: "prod_serakki",
						features: [
							"prod_serakki",
						],
					},
				]);
			expect(
				confirmed.map(({ id, consent, consentHash, total }) => ({
					id,
					consent,
					consentHash,
					total,
				})),
			).toEqual([
				{
					id: "cs_paid",
					consent: "accepted",
					consentHash: createHash("sha256").update("Exact accepted text").digest("hex"),
					total: 2904,
				},
				{
					id: "cs_free",
					consent: null,
					consentHash: null,
					total: 0,
				},
				{
					id: "cs_paid",
					consent: "accepted",
					consentHash: createHash("sha256").update("Exact accepted text").digest("hex"),
					total: 2904,
				},
				{
					id: "cs_free",
					consent: null,
					consentHash: null,
					total: 0,
				},
			]);
			expect(confirmed[0]).toMatchObject({
				customer: "cus_owner",
				at: 1_700_000_000,
				email: "player@example.test",
				currency: "eur",
				subtotal: 2400,
				discount: 0,
				tax: 504,
				documents: PurchaseContractDocuments.hash,
			});
		}),
);
