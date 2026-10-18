import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { StripeError } from "~/stripe/error/StripeError";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import { syncStripeEntitlementsFx } from "~/stripe/fx/syncStripeEntitlementsFx";
import { readEntitlementsFx } from "~/entitlement/fx/readEntitlementsFx";
import type { PurchasedProductSchema } from "~/stripe/schema/PurchasedProductSchema";
import { featureFn, productFn, sessionFn } from "./createStripeEntitlementSourceFx.test/fixture";
import { createFixtureFn } from "./readStripeEntitlementsFx.batch.test/fixture";
import { createFixtureFx } from "./syncStripeEntitlementsFx.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"Stripe product and entitlement snapshots",
	() => {
		it("projects free purchases into parents and grants, retains Products without Features and replaces only the requested Customer", async () => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const { database } = yield* createFixtureFx;
						const fixture = createFixtureFn({
							purchases: 1,
						});
						fixture.sessions[0] = sessionFn("cs_0");
						fixture.products[0] = productFn("prod_0", {
							license: "serakki-mini",
						});
						fixture.features.set("prod_0", [
							featureFn("mini"),
							featureFn("desktop-mini"),
						]);
						const source = yield* createStripeEntitlementSourceFx({
							key: "fixture",
							environment: "dev",
							fetchFn: fixture.fetchFn,
						});
						const owner = yield* Effect.promise(() =>
							database
								.selectFrom("stripe")
								.selectAll()
								.where("customer", "=", "cus_owner")
								.executeTakeFirstOrThrow(),
						);
						const syncFx = () =>
							syncStripeEntitlementsFx({
								database,
								source,
								customer: "cus_owner",
							});
						const observed = [
							{
								id: "prod_0",
								code: "serakki-mini",
								features: [
									"mini",
									"desktop-mini",
								],
							},
						];
						expect(yield* syncFx()).toEqual(observed);
						expect(
							yield* Effect.promise(() =>
								database.selectFrom("product").selectAll().execute(),
							),
						).toEqual([
							{
								...owner,
								id: "prod_0",
								code: "serakki-mini",
							},
						]);
						expect(
							yield* Effect.promise(() =>
								database
									.selectFrom("entitlement")
									.selectAll()
									.orderBy("feature")
									.execute(),
							),
						).toEqual([
							{
								...owner,
								product: "prod_0",
								feature: "desktop-mini",
							},
							{
								...owner,
								product: "prod_0",
								feature: "mini",
							},
						]);
						yield* syncStripeEntitlementsFx({
							database,
							source: {
								readFx: () => Effect.succeed(observed),
							},
							customer: "cus_other",
						});
						fixture.features.set("prod_0", []);
						yield* syncFx();
						expect(
							yield* readEntitlementsFx({
								database,
								user: owner.user,
							}),
						).toEqual([]);
						expect(
							yield* Effect.promise(() =>
								database
									.selectFrom("product")
									.selectAll()
									.where("customer", "=", "cus_owner")
									.execute(),
							),
						).toHaveLength(1);
						fixture.sessions.length = 0;
						yield* syncFx();
						expect(
							yield* Effect.promise(() =>
								database
									.selectFrom("product")
									.selectAll()
									.where("customer", "=", "cus_owner")
									.execute(),
							),
						).toEqual([]);
						expect(
							yield* Effect.promise(() =>
								database
									.selectFrom("entitlement")
									.selectAll()
									.where("customer", "=", "cus_other")
									.execute(),
							),
						).toHaveLength(2);
					}),
				),
			);
		});
		it("rolls back the parent and cascaded grants on source or child insertion failure and rejects unmapped Customers before HTTP", async () => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const { database } = yield* createFixtureFx;
						const product: PurchasedProductSchema.Type = {
							id: "prod_original",
							code: "original",
							features: [
								"studio",
							],
						};
						const syncFx = (
							readFx: syncStripeEntitlementsFx.Props["source"]["readFx"],
							customer = "cus_owner",
						) =>
							syncStripeEntitlementsFx({
								database,
								source: {
									readFx,
								},
								customer,
							});
						yield* syncFx(() =>
							Effect.succeed([
								product,
							]),
						);
						const products = yield* Effect.promise(() =>
							database.selectFrom("product").selectAll().execute(),
						);
						const grants = yield* Effect.promise(() =>
							database.selectFrom("entitlement").selectAll().execute(),
						);
						expect(
							Result.isFailure(
								yield* syncFx(() =>
									Effect.fail(
										new StripeError({
											reason: "unavailable",
										}),
									),
								).pipe(Effect.result),
							),
						).toBe(true);
						// The duplicate child fails after the old parent and its grants were deleted and a new parent inserted.
						expect(
							Result.isFailure(
								yield* syncFx(() =>
									Effect.succeed([
										{
											id: "prod_new",
											code: "new",
											features: [
												"mini",
												"mini",
											],
										},
									]),
								).pipe(Effect.result),
							),
						).toBe(true);
						expect(
							yield* Effect.promise(() =>
								database.selectFrom("product").selectAll().execute(),
							),
						).toEqual(products);
						expect(
							yield* Effect.promise(() =>
								database.selectFrom("entitlement").selectAll().execute(),
							),
						).toEqual(grants);
						let called = false;
						expect(
							Result.isFailure(
								yield* syncFx(
									() =>
										Effect.sync(() => {
											called = true;
											return [];
										}),
									"cus_missing",
								).pipe(Effect.result),
							),
						).toBe(true);
						expect(called).toBe(false);
					}),
				),
			);
		});
	},
);
