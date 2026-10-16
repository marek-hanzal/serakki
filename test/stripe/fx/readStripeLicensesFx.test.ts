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
	"owns free and archived serapacks from every purchase and item page while services and unpaid sessions grant nothing",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn();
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
				itemFn(
					"li_free",
					productFn("prod_mini", {
						license: "mini",
						type: "public",
						pack: "mini",
					}),
				),
				itemFn(
					"li_service",
					productFn("prod_studio", {
						license: "studio",
						kind: "service",
					}),
				),
				itemFn(
					"li_foreign",
					productFn("prod_foreign", {
						environment: "prod",
					}),
				),
			]);
			fixture.pages.set("/v1/checkout/sessions/cs_paid/line_items", [
				itemFn("li_archived", "prod_archived"),
			]);
			fixture.objects.set("/v1/products/prod_archived", {
				...productFn("prod_archived", {
					license: "game",
					pack: "game",
				}),
				active: false,
			});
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

it.effect(
	"any refunded amount revokes the complete purchase and a lost dispute revokes while won or pending retains ownership",
	() =>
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
				...[
					"lost",
					"won",
					"under_review",
				].map((status) =>
					sessionFn(`cs_${status}`, {
						payment_status: "paid",
						amount_total: 2000,
						payment_intent: paymentFn(`pi_${status}`, {
							disputed: true,
						}),
					}),
				),
			]);
			for (const status of [
				"lost",
				"won",
				"under_review",
			]) {
				fixture.pages.set(`/v1/checkout/sessions/cs_${status}/line_items`, [
					itemFn(`li_${status}`, productFn(`prod_${status}`)),
				]);
			}
			// Dispute pages are selected by charge, rather than being account-wide evidence.
			const fetchFn: typeof fetch = (input, init) => {
				const url = new URL(input instanceof Request ? input.url : String(input));
				if (url.pathname === "/v1/disputes") {
					const charge = url.searchParams.get("charge");
					const status = charge?.slice("ch_pi_".length);
					const first = status === "lost" && !url.searchParams.has("starting_after");
					return Promise.resolve(
						Response.json({
							object: "list",
							has_more: first,
							data: [
								{
									id: first ? "du_older_won" : `du_${status}`,
									object: "dispute",
									charge,
									status: first ? "won" : status,
								},
							],
						}),
					);
				}
				return fixture.fetchFn(input, init);
			};
			const catalog = yield* createStripeCatalogFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn,
			});
			expect(
				(yield* catalog.readLicensesFx("cus_owner")).map((license) => license.purchase),
			).toEqual([
				"cs_won",
				"cs_under_review",
			]);
			expect(
				fixture.requests.some((request) => request.url.includes("cs_partial/line_items")),
			).toBe(false);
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
			fixture.objects.set("/v1/products/prod_game", productFn("prod_game"));
			fixture.pages.set("/v1/products", [
				productFn("prod_game"),
			]);
			const catalog = yield* createStripeCatalogFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			yield* catalog.readCatalogFx();
			expect(yield* catalog.readLicensesFx("cus_owner")).toEqual([
				{
					license: "prod_game",
					product: "prod_game",
					purchase: "cs_paid",
					pack: "prod_game",
				},
			]);
			fixture.objects.set("/v1/products/prod_game", productFn("prod_foreign"));
			const result = yield* catalog.readLicensesFx("cus_owner").pipe(Effect.result);
			expect(Result.isFailure(result) && result.failure.reason).toBe("source");
		}),
);
