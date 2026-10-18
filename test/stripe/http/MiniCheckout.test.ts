import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import {
	createMiniStripeFixtureFn,
	mini,
	publicKey,
	secret,
	webhookRequestFn,
} from "./MiniCheckout.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Mini Checkout and webhook", () => {
	it("binds Checkout to the admitted account and records fresh free ownership through the public signed route, including duplicate and out-of-order delivery", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, database, connectionString } = yield* createTestPostgresFx();
					const user = randomUUID();
					const other = randomUUID();
					yield* Effect.tryPromise(() =>
						pool.query(
							`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest(ARRAY[$1, $2]::uuid[]) AS id`,
							[
								user,
								other,
							],
						),
					);
					yield* Effect.tryPromise(() =>
						database
							.insertInto("stripe")
							.values([
								{
									user,
									customer: "cus_owner",
								},
								{
									user: other,
									customer: "cus_other",
								},
							])
							.execute(),
					);
					vi.stubEnv("STRIPE_API_KEY", "fixture-private-stripe-key");
					vi.stubEnv("STRIPE_PUBLIC_KEY", publicKey);
					vi.stubEnv("APP_ENV", "fixture");
					vi.stubEnv(
						"SERAKKI_STRIPE_OFFERS",
						JSON.stringify([
							mini,
						]),
					);
					vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
					const provider = createMiniStripeFixtureFn();
					vi.stubGlobal("fetch", provider.fetchFn);
					const fixture = yield* Effect.acquireRelease(
						Effect.promise(() =>
							createCloudFixtureFn({
								connectionString,
								user,
							}),
						),
						(fixture) => Effect.promise(() => fixture.runtime.dispose()),
					);
					// Attach native parent middleware, including the raw-body cloud admission.
					yield* Effect.promise(() => import("~/_route"));
					const { Route } = yield* Effect.promise(
						() => import("~/@routes/api/stripe/webhook"),
					);
					const hookFn = (request = webhookRequestFn()) =>
						invokeServerRouteTestFn(Route, request);
					const input = {
						license: "serakki-mini",
						currency: "usd",
						attempt: randomUUID(),
					};
					const checkout = yield* Effect.promise(() =>
						fixture.invokeFn(fixture.stripe.stripeCheckoutFn, input),
					);
					expect(checkout.status).toBe(200);
					expect(yield* Effect.promise(() => checkout.json())).toEqual({
						id: "cs_mini",
						clientSecret: "cs_mini_secret_fixture",
						publicKey,
						ui: "elements",
					});
					const body = new URLSearchParams(
						yield* Effect.promise(() => provider.requests[0]!.clone().text()),
					);
					expect(Object.fromEntries(body)).toEqual({
						mode: "payment",
						customer: "cus_owner",
						currency: "usd",
						"line_items[0][price]": "price_mini_usd",
						"line_items[0][quantity]": "1",
						ui_mode: "elements",
						"managed_payments[enabled]": "false",
						"automatic_tax[enabled]": "false",
						"invoice_creation[enabled]": "false",
						integration_identifier: expect.stringMatching(/^serakki_[a-z]{8}$/),
						return_url: "https://dev.serakki.test/my/serapacks?checkout=complete",
					});
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("entitlement").selectAll().execute(),
						),
					).toEqual([]);
					const forged = yield* Effect.promise(() =>
						fixture.invokeFn(fixture.stripe.stripeCheckoutFn, {
							...input,
							customer: "cus_other",
							price: "price_paid",
						}),
					);
					expect(forged.status).toBe(400);
					const crossOrigin = yield* Effect.promise(() =>
						fixture.invokeFn(
							fixture.stripe.stripeCheckoutFn,
							input,
							fixture.requestFn("POST", "https://evil.test"),
						),
					);
					expect(crossOrigin.status).toBe(403);
					fixture.state.mode = "none";
					expect(
						(yield* Effect.promise(() =>
							fixture.invokeFn(fixture.stripe.stripeCheckoutFn, input),
						)).status,
					).toBe(401);
					fixture.state.mode = "valid";
					expect(provider.requests).toHaveLength(1);

					const invalid = yield* Effect.promise(() =>
						hookFn(
							webhookRequestFn({
								signature: "t=0,v1=bad",
							}),
						),
					);
					expect(invalid.status).toBe(400);
					expect(
						(yield* Effect.promise(() =>
							hookFn(
								webhookRequestFn({
									timestamp: Math.floor(Date.now() / 1000) - 301,
								}),
							),
						)).status,
					).toBe(400);
					const signed = webhookRequestFn();
					const tampered = new Request(signed.url, {
						method: "POST",
						headers: signed.headers,
						body: `${yield* Effect.promise(() => signed.text())} `,
					});
					expect((yield* Effect.promise(() => hookFn(tampered))).status).toBe(400);
					expect(
						(yield* Effect.promise(() =>
							hookFn(
								webhookRequestFn({
									customer: "cus_foreign",
								}),
							),
						)).status,
					).toBe(200);
					expect(
						(yield* Effect.promise(() =>
							hookFn(
								webhookRequestFn({
									type: "customer.updated",
								}),
							),
						)).status,
					).toBe(200);
					expect(provider.requests).toHaveLength(1);

					// A signed event's unpaid payload cannot override the fresh zero-cost completed order (no PaymentIntent).
					provider.state.completed = true;
					expect((yield* Effect.promise(() => hookFn())).status).toBe(200);
					const rowsFn = () =>
						database
							.selectFrom("entitlement")
							.select([
								"user",
								"product",
								"customer",
								"feature",
							])
							.orderBy("feature")
							.execute();
					expect(yield* Effect.tryPromise(rowsFn)).toEqual([
						{
							user,
							product: "prod_mini",
							customer: "cus_owner",
							feature: "desktop-mini",
						},
						{
							user,
							product: "prod_mini",
							customer: "cus_owner",
							feature: "mini",
						},
					]);
					expect((yield* Effect.promise(() => hookFn())).status).toBe(200);
					expect(yield* Effect.tryPromise(rowsFn)).toHaveLength(2);
					const owned = yield* Effect.promise(() =>
						fixture.invokeFn(
							fixture.stripe.readEntitlementsFn,
							undefined,
							fixture.requestFn("GET"),
						),
					);
					expect(yield* Effect.promise(() => owned.json())).toEqual([
						{
							product: "prod_mini",
							code: "serakki-mini",
							feature: "desktop-mini",
						},
						{
							product: "prod_mini",
							code: "serakki-mini",
							feature: "mini",
						},
					]);
					fixture.state.user = other;
					const foreign = yield* Effect.promise(() =>
						fixture.invokeFn(
							fixture.stripe.readEntitlementsFn,
							undefined,
							fixture.requestFn("GET"),
						),
					);
					expect(yield* Effect.promise(() => foreign.json())).toEqual([]);
					fixture.state.user = user;
					provider.state.failed = true;
					const failed = yield* Effect.promise(() => hookFn());
					expect(failed.status).toBe(503);
					expect(yield* Effect.promise(() => failed.text())).not.toContain(
						"fixture-private",
					);
					expect(yield* Effect.tryPromise(rowsFn)).toHaveLength(2);
					provider.state.failed = false;
					provider.state.completed = false;
					// An older completion nudge arriving late observes today's missing purchase and clears the current snapshot.
					expect((yield* Effect.promise(() => hookFn())).status).toBe(200);
					expect(yield* Effect.tryPromise(rowsFn)).toEqual([]);
					expect(
						(yield* Effect.promise(() =>
							invokeServerRouteTestFn(
								Route,
								new Request("https://dev.serakki.test/api/stripe/webhook"),
							),
						)).status,
					).toBe(405);
				}),
			),
			{
				signal: AbortSignal.timeout(15_000),
			},
		);
	});
});
