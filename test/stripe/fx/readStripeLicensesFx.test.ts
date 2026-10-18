import { it } from "@effect/vitest";
import { Effect, Result } from "effect";
import { expect } from "vitest";
import { createStripeCatalogFx } from "~/stripe/fx/createStripeCatalogFx";
import {
	createFixtureFn,
	itemFn,
	paymentFn,
	productFn,
	sessionFn,
} from "./createStripeCatalogFx.test/fixture";

it.effect(
	"owns free applications and archived content across purchase pages while unpaid sessions grant nothing",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn();
			const mini = productFn("prod_mini", {
				license: "mini",
				kind: "application",
				type: "public",
				pack: "mini",
			});
			const foreign = productFn("prod_foreign", {
				environment: "prod",
			});
			const archived = {
				...productFn("prod_archived", {
					license: "game",
					pack: "game",
				}),
				active: false,
			};
			fixture.pages.set("/v1/products", [
				mini,
				foreign,
				archived,
			]);
			fixture.pages.set("/v1/checkout/sessions", [
				sessionFn("cs_free"),
				sessionFn("cs_unpaid", {
					payment_status: "unpaid",
				}),
				sessionFn("cs_paid", {
					payment_status: "paid",
					amount_total: 2000,
					payment_intent: paymentFn("pi_paid"),
				}),
			]);
			fixture.pages.set("/v1/checkout/sessions/cs_free/line_items", [
				itemFn("li_free", mini.id),
				itemFn("li_foreign", foreign.id),
			]);
			fixture.pages.set("/v1/checkout/sessions/cs_paid/line_items", [
				itemFn("li_archived", "prod_archived"),
			]);
			const catalog = yield* createStripeCatalogFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* catalog.readLicensesFx("cus_owner")).toEqual([
				{
					license: "mini",
					product: "prod_mini",
					purchase: "cs_free",
					pack: "mini",
				},
				{
					license: "game",
					product: "prod_archived",
					purchase: "cs_paid",
					pack: "game",
				},
			]);
			const sessions = fixture.requests.filter(
				(request) => new URL(request.url).pathname === "/v1/checkout/sessions",
			);
			expect(sessions).toHaveLength(3);
			for (const request of sessions)
				expect(new URL(request.url).searchParams.get("customer")).toBe("cus_owner");
			expect(
				fixture.requests.some((request) => request.url.includes("cs_unpaid/line_items")),
			).toBe(false);
			expect(
				fixture.requests.some((request) => request.url.includes("payment_intents")),
			).toBe(false);
		}),
);

it.effect("any refund excludes its purchase while another clean payment retains ownership", () =>
	Effect.gen(function* () {
		const fixture = createFixtureFn();
		fixture.pages.set("/v1/checkout/sessions", [
			sessionFn("cs_partial", {
				payment_status: "paid",
				amount_total: 2000,
				payment_intent: paymentFn("pi_partial", {
					amount_refunded: 1,
				}),
			}),
			sessionFn("cs_refunded", {
				payment_status: "paid",
				amount_total: 2000,
				payment_intent: paymentFn("pi_refunded", {
					amount_refunded: 2000,
				}),
			}),
			sessionFn("cs_clean", {
				payment_status: "paid",
				amount_total: 2000,
				payment_intent: paymentFn("pi_clean"),
			}),
		]);
		for (const id of [
			"partial",
			"refunded",
			"clean",
		]) {
			fixture.pages.set(`/v1/checkout/sessions/cs_${id}/line_items`, [
				itemFn(`li_${id}`, "prod_game"),
			]);
		}
		fixture.pages.set("/v1/products", [
			productFn("prod_game"),
		]);
		const catalog = yield* createStripeCatalogFx({
			key: "fixture-key",
			environment: "dev",
			fetchFn: fixture.fetchFn,
		});
		expect(
			(yield* catalog.readLicensesFx("cus_owner")).map((license) => license.purchase),
		).toEqual([
			"cs_clean",
		]);
		expect(
			fixture.requests.some((request) =>
				/\/line_items|\/disputes/.test(new URL(request.url).pathname),
			),
		).toBe(false);
	}),
);

it.effect(
	"both promotion prices and the regular price prove the same full application ownership",
	() =>
		Effect.gen(function* () {
			for (const amount of [
				600,
				1800,
				2400,
			]) {
				const fixture = createFixtureFn();
				fixture.pages.set("/v1/products", [
					productFn("prod_full", {
						license: "serakki",
						kind: "application",
						pack: "serakki",
					}),
				]);
				fixture.pages.set("/v1/checkout/sessions", [
					sessionFn("cs_full", {
						payment_status: "paid",
						amount_total: amount,
						payment_intent: paymentFn("pi_full"),
					}),
				]);
				fixture.pages.set("/v1/checkout/sessions/cs_full/line_items", [
					itemFn("li_full", "prod_full"),
				]);
				const catalog = yield* createStripeCatalogFx({
					key: "fixture-key",
					environment: "dev",
					fetchFn: fixture.fetchFn,
				});
				expect(yield* catalog.readLicensesFx("cus_owner")).toEqual([
					{
						license: "serakki",
						product: "prod_full",
						purchase: "cs_full",
						pack: "serakki",
					},
				]);
				expect(yield* catalog.readOutcomesFx("cus_owner")).toEqual([
					{
						product: "prod_full",
						license: "serakki",
						state: "active",
					},
				]);
			}
		}),
);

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
			const catalog = yield* createStripeCatalogFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			const result = yield* catalog.readLicensesFx("cus_owner").pipe(Effect.result);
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
			const catalog = yield* createStripeCatalogFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* catalog.readLicensesFx("cus_owner")).toEqual([
				{
					license: "prod_game",
					product: "prod_game",
					purchase: "cs_paid",
					pack: "prod_game",
				},
			]);
			fixture.pages.set("/v1/products", [
				productFn("prod_foreign"),
			]);
			const result = yield* catalog.readLicensesFx("cus_owner").pipe(Effect.result);
			expect(Result.isFailure(result) && result.failure.reason).toBe("source");
		}),
);
