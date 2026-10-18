import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { StripeError } from "~/stripe/error/StripeError";
import { createStripeCatalogFx } from "~/stripe/fx/createStripeCatalogFx";
import { syncStripeLicensesFx } from "~/stripe/fx/syncStripeLicensesFx";
import type { LicenseOutcomeSchema } from "~/stripe/schema/LicenseOutcomeSchema";
import { productFn, sessionFn } from "./createStripeCatalogFx.test/fixture";
import { createFixtureFn } from "./readStripeLicensesFx.batch.test/fixture";
import { createFixtureFx } from "./syncStripeLicensesFx.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Stripe license synchronization", () => {
	it("passes completed zero-cost Mini evidence through the HTTP reader into real SQL without a PaymentIntent", async () => {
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
						type: "public",
						pack: "serakki-mini",
					});
					const source = yield* createStripeCatalogFx({
						key: "fixture",
						environment: "dev",
						fetchFn: fixture.fetchFn,
					});
					expect(
						yield* syncStripeLicensesFx({
							database,
							source,
							customer: "cus_owner",
						}),
					).toEqual([
						{
							product: "prod_0",
							license: "serakki-mini",
							state: "active",
						},
					]);
					expect(
						yield* Effect.tryPromise(() =>
							database
								.selectFrom("stripe_license")
								.select([
									"customer",
									"product",
									"license",
									"state",
								])
								.execute(),
						),
					).toEqual([
						{
							customer: "cus_owner",
							product: "prod_0",
							license: "serakki-mini",
							state: "active",
						},
					]);
					expect(fixture.requests).toHaveLength(2);
				}),
			),
		);
	});

	it("appends observations, retires absent Products and preserves another Customer's history", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createFixtureFx;
					const mini: LicenseOutcomeSchema.Type = {
						product: "prod_mini",
						license: "serakki-mini",
						state: "active",
					};
					const unknown: LicenseOutcomeSchema.Type = {
						product: "prod_unknown",
						license: "unknown",
						state: "hold",
					};
					const syncFx = (
						customer: string,
						outcomes: readonly LicenseOutcomeSchema.Type[],
					) =>
						syncStripeLicensesFx({
							database,
							customer,
							source: {
								readOutcomesFx: () => Effect.succeed(outcomes),
							},
						});
					yield* syncFx("cus_other", [
						mini,
					]);
					yield* syncFx("cus_owner", [
						mini,
						unknown,
					]);
					expect(
						yield* syncFx("cus_owner", [
							unknown,
						]),
					).toEqual([
						unknown,
						{
							...mini,
							state: "inactive",
						},
					]);
					const history = yield* Effect.tryPromise(() =>
						database.selectFrom("stripe_license").selectAll().orderBy("at").execute(),
					);
					expect(
						history
							.filter((row) => row.customer === "cus_owner")
							.map(({ product, state }) => ({
								product,
								state,
							})),
					).toEqual([
						{
							product: "prod_mini",
							state: "active",
						},
						{
							product: "prod_unknown",
							state: "hold",
						},
						{
							product: "prod_unknown",
							state: "hold",
						},
						{
							product: "prod_mini",
							state: "inactive",
						},
					]);
					expect(history.filter((row) => row.customer === "cus_other")).toHaveLength(1);
					expect(history.every((row) => row.at instanceof Date)).toBe(true);
					expect(
						(yield* syncFx("cus_owner", [])).every((row) => row.state === "inactive"),
					).toBe(true);
				}),
			),
		);
	});

	it("rolls back provider and SQL failures, sanitizes errors and releases the Customer for a retry", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createFixtureFx;
					const mini: LicenseOutcomeSchema.Type = {
						product: "prod_mini",
						license: "serakki-mini",
						state: "active",
					};
					const runFx = (
						readOutcomesFx: syncStripeLicensesFx.Props["source"]["readOutcomesFx"],
					) =>
						syncStripeLicensesFx({
							database,
							customer: "cus_owner",
							source: {
								readOutcomesFx,
							},
						});
					yield* runFx(() =>
						Effect.succeed([
							mini,
						]),
					);
					const unavailable = yield* runFx(() =>
						Effect.fail(
							new StripeError({
								reason: "unavailable",
							}),
						),
					).pipe(Effect.result);
					expect(Result.isFailure(unavailable) && unavailable.failure.reason).toBe(
						"unavailable",
					);
					const invalid = yield* runFx(() =>
						Effect.succeed([
							{
								...mini,
								state: "inactive",
							},
							{
								product: "prod_rejected",
								license: " ",
								state: "active",
							},
						]),
					).pipe(Effect.result);
					expect(Result.isFailure(invalid) && invalid.failure.reason).toBe("unavailable");
					expect(JSON.stringify(invalid)).not.toContain("stripe_license");
					expect(
						yield* Effect.tryPromise(() =>
							database
								.selectFrom("stripe_license")
								.select([
									"product",
									"state",
								])
								.execute(),
						),
					).toEqual([
						{
							product: "prod_mini",
							state: "active",
						},
					]);
					yield* runFx(() =>
						Effect.succeed([
							{
								...mini,
								state: "inactive",
							},
						]),
					);
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("stripe_license").selectAll().execute(),
						),
					).toHaveLength(2);
				}),
			),
		);
	});

	it("rejects an unmapped Customer before any provider read or history write", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createFixtureFx;
					let reads = 0;
					const result = yield* syncStripeLicensesFx({
						database,
						customer: "cus_unmapped",
						source: {
							readOutcomesFx: () =>
								Effect.sync(() => {
									reads++;
									return [];
								}),
						},
					}).pipe(Effect.result);
					expect(Result.isFailure(result) && result.failure.reason).toBe("source");
					expect(reads).toBe(0);
				}),
			),
		);
	});
});
