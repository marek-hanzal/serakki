import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import {
	createFixtureFn,
	featureFn,
	itemFn,
	paymentFn,
	productFn,
	sessionFn,
} from "../fx/createStripeEntitlementSourceFx.test/fixture";
import { secret, webhookRequestFn } from "./MiniCheckout.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"Entitlement payment-event admission",
	() => {
		it("uses signed refund and dispute events only as nudges, preserving the last complete snapshot on failure and accepting out-of-order recovery", async () => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const { pool, database, connectionString } = yield* createTestPostgresFx();
						const user = randomUUID();
						yield* Effect.promise(() =>
							pool.query(
								`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, 'Owner', $2, true, now(), now())`,
								[
									user,
									`${user}@example.test`,
								],
							),
						);
						yield* Effect.promise(() =>
							database
								.insertInto("stripe")
								.values({
									user,
									customer: "cus_owner",
								})
								.execute(),
						);
						const provider = createFixtureFn();
						provider.pages.set("/v1/products", [
							productFn("prod_game"),
						]);
						provider.pages.set("/v1/products/prod_game/features", [
							featureFn("serakki"),
							featureFn("desktop-serakki"),
						]);
						provider.objects.set("/v1/charges/ch_payment", {
							id: "ch_payment",
							object: "charge",
							customer: "cus_owner",
						});
						provider.objects.set("/v1/payment_intents/pi_payment", {
							id: "pi_payment",
							object: "payment_intent",
							customer: "cus_owner",
						});
						const updateFn = (status: string, refunded = 0) => {
							provider.pages.set("/v1/checkout/sessions", [
								sessionFn("cs_paid", {
									payment_status: "paid",
									amount_total: 2400,
									payment_intent: paymentFn("pi_payment", {
										disputed: true,
										amount_refunded: refunded,
									}),
									line_items: {
										object: "list",
										has_more: false,
										data: [
											itemFn("li_game", "prod_game"),
										],
									},
								}),
							]);
							provider.pages.set("/v1/disputes", [
								{
									id: "du_payment",
									object: "dispute",
									charge: "ch_pi_payment",
									status,
								},
							]);
						};
						updateFn("needs_response");
						vi.stubEnv("STRIPE_API_KEY", "fixture-key");
						vi.stubEnv("APP_ENV", "fixture");
						vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
						vi.stubGlobal("fetch", provider.fetchFn);
						yield* Effect.acquireRelease(
							Effect.promise(() =>
								createCloudFixtureFn({
									connectionString,
									user,
								}),
							),
							(fixture) => Effect.promise(() => fixture.runtime.dispose()),
						);
						yield* Effect.promise(() => import("~/_route"));
						const { Route } = yield* Effect.promise(
							() => import("~/@routes/api/stripe/webhook"),
						);
						const hookFn = (type: string, object: unknown) =>
							invokeServerRouteTestFn(
								Route,
								webhookRequestFn({
									body: JSON.stringify({
										id: "evt_duplicate",
										object: "event",
										type,
										data: {
											object,
										},
									}),
								}),
							);
						const rowsFn = () =>
							database
								.selectFrom("entitlement")
								.selectAll()
								.orderBy("feature")
								.execute();
						const dispute = {
							object: "dispute",
							charge: "ch_payment",
							status: "lost",
						};
						// Payload claims lost, but fresh Stripe says open: both Features remain usable.
						expect(
							(yield* Effect.promise(() => hookFn("charge.dispute.created", dispute)))
								.status,
						).toBe(200);
						let rows = yield* Effect.promise(rowsFn);
						expect(rows.map((row) => row.feature)).toEqual([
							"desktop-serakki",
							"serakki",
						]);
						updateFn("lost");
						expect(
							(yield* Effect.promise(() =>
								hookFn("charge.dispute.closed", {
									...dispute,
									status: "won",
								}),
							)).status,
						).toBe(200);
						rows = yield* Effect.promise(rowsFn);
						expect(rows).toEqual([]);
						updateFn("won");
						// Same event ID and an older event type still reread fresh truth rather than restore stale payload state.
						expect(
							(yield* Effect.promise(() => hookFn("charge.dispute.created", dispute)))
								.status,
						).toBe(200);
						expect(yield* Effect.promise(rowsFn)).toHaveLength(2);
						updateFn("won", 1);
						expect(
							(yield* Effect.promise(() =>
								hookFn("refund.updated", {
									object: "refund",
									charge: null,
									payment_intent: "pi_payment",
								}),
							)).status,
						).toBe(200);
						expect(yield* Effect.promise(rowsFn)).toEqual([]);
						updateFn("won");
						expect(
							(yield* Effect.promise(() =>
								hookFn("refund.failed", {
									object: "refund",
									charge: "ch_payment",
									payment_intent: "pi_payment",
								}),
							)).status,
						).toBe(200);
						const previous = yield* Effect.promise(rowsFn);
						expect(previous).toHaveLength(2);
						provider.pages.delete("/v1/products");
						expect(
							(yield* Effect.promise(() =>
								hookFn("charge.refunded", {
									object: "charge",
									customer: "cus_owner",
								}),
							)).status,
						).toBe(503);
						expect(yield* Effect.promise(rowsFn)).toEqual(previous);
						// The identity-only provider lookup must not substitute a different Charge, or acknowledge it as processed.
						provider.objects.set("/v1/charges/ch_payment", {
							id: "ch_other",
							object: "charge",
							customer: "cus_owner",
						});
						expect(
							(yield* Effect.promise(() =>
								hookFn("refund.created", {
									object: "refund",
									charge: "ch_payment",
									payment_intent: "pi_payment",
								}),
							)).status,
						).toBe(503);
						expect(yield* Effect.promise(rowsFn)).toEqual(previous);
					}),
				),
			);
		});
	},
);
