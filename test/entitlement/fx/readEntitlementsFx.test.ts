import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readEntitlementsFx } from "~/entitlement/fx/readEntitlementsFx";
import { createFixtureFx } from "~test/stripe/fx/syncStripeEntitlementsFx.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"Account product and entitlement integrity",
	() => {
		it("rejects cross-account Customer and parent wiring, joins exact source identity and cascades account cleanup", async () => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const { database, pool } = yield* createFixtureFx;
						const owner = yield* Effect.promise(() =>
							database
								.selectFrom("stripe")
								.selectAll()
								.where("customer", "=", "cus_owner")
								.executeTakeFirstOrThrow(),
						);
						const other = yield* Effect.promise(() =>
							database
								.selectFrom("stripe")
								.selectAll()
								.where("customer", "=", "cus_other")
								.executeTakeFirstOrThrow(),
						);
						yield* Effect.promise(async () => {
							await expect(
								database
									.insertInto("product")
									.values({
										user: owner.user,
										customer: other.customer,
										id: "prod_shared",
										code: "forged",
									})
									.execute(),
							).rejects.toMatchObject({
								code: "23503",
							});
							await database
								.insertInto("product")
								.values([
									{
										...owner,
										id: "prod_shared",
										code: "owner-code",
									},
									{
										...other,
										id: "prod_shared",
										code: "other-code",
									},
									{
										...owner,
										id: "prod_unmapped",
										code: "unknown",
									},
								])
								.execute();
							await expect(
								database
									.insertInto("entitlement")
									.values({
										user: owner.user,
										customer: other.customer,
										product: "prod_shared",
										feature: "studio",
									})
									.execute(),
							).rejects.toMatchObject({
								code: "23503",
							});
							await expect(
								database
									.insertInto("entitlement")
									.values({
										...owner,
										product: "prod_missing",
										feature: "studio",
									})
									.execute(),
							).rejects.toMatchObject({
								code: "23503",
							});
							await database
								.insertInto("entitlement")
								.values([
									{
										...owner,
										product: "prod_shared",
										feature: "studio",
									},
									{
										...other,
										product: "prod_shared",
										feature: "desktop-serakki",
									},
								])
								.execute();
						});
						expect(
							yield* readEntitlementsFx({
								database,
								user: owner.user,
							}),
						).toEqual([
							{
								product: "prod_shared",
								code: "owner-code",
								feature: "studio",
							},
						]);
						expect(
							yield* readEntitlementsFx({
								database,
								user: other.user,
							}),
						).toEqual([
							{
								product: "prod_shared",
								code: "other-code",
								feature: "desktop-serakki",
							},
						]);
						yield* Effect.promise(() =>
							pool.query('DELETE FROM auth."user" WHERE id=$1', [
								owner.user,
							]),
						);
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
									.where("user", "=", owner.user)
									.execute(),
							),
						).toEqual([]);
						expect(
							yield* Effect.promise(() =>
								database
									.selectFrom("entitlement")
									.selectAll()
									.where("customer", "=", other.customer)
									.execute(),
							),
						).toHaveLength(1);
					}),
				),
			);
		});
	},
);
