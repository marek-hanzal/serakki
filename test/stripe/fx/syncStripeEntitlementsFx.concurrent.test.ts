import { Deferred, Effect, Fiber } from "effect";
import { describe, expect, it } from "vitest";
import { syncStripeEntitlementsFx } from "~/stripe/fx/syncStripeEntitlementsFx";
import { createFixtureFx } from "./syncStripeEntitlementsFx.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"Stripe Customer read serialization",
	() => {
		it("blocks B before its Stripe read while A is running and allows a different Customer to commit", async () => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const { database, pool } = yield* createFixtureFx;
						const started = yield* Deferred.make<void>();
						const release = yield* Deferred.make<void>();
						let current = true;
						const reads: string[] = [];
						const source = {
							readFx: (customer: string) =>
								Effect.gen(function* () {
									reads.push(customer);
									const granted = current;
									if (reads.length === 1) {
										yield* Deferred.succeed(started, undefined);
										yield* Deferred.await(release);
									}
									return [
										{
											id: "prod_mini",
											code: "serakki-mini",
											features: granted
												? [
														"mini",
													]
												: [],
										},
									];
								}),
						};
						const a = yield* syncStripeEntitlementsFx({
							database,
							source,
							customer: "cus_owner",
						}).pipe(Effect.forkChild);
						yield* Deferred.await(started);
						const b = yield* syncStripeEntitlementsFx({
							database,
							source,
							customer: "cus_owner",
						}).pipe(Effect.forkChild);
						// Observe a real PostgreSQL lock waiter, not a scheduler delay before B begins.
						yield* Effect.gen(function* () {
							while (true) {
								const waiting = yield* Effect.tryPromise(() =>
									pool.query<{
										waiting: number;
									}>(
										"SELECT count(*)::integer AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
									),
								);
								if ((waiting.rows[0]?.waiting ?? 0) > 0) return;
								yield* Effect.sleep(5);
							}
						}).pipe(Effect.timeout(5_000));
						expect(reads).toEqual([
							"cus_owner",
						]);
						expect(
							yield* syncStripeEntitlementsFx({
								database,
								source,
								customer: "cus_other",
							}),
						).toEqual([
							{
								id: "prod_mini",
								code: "serakki-mini",
								features: [
									"mini",
								],
							},
						]);
						current = false;
						yield* Deferred.succeed(release, undefined);
						expect((yield* Fiber.join(a))[0]?.features).toEqual([
							"mini",
						]);
						expect((yield* Fiber.join(b))[0]?.features).toEqual([]);
						expect(reads).toEqual([
							"cus_owner",
							"cus_other",
							"cus_owner",
						]);
						const snapshot = yield* Effect.promise(() =>
							database
								.selectFrom("entitlement")
								.selectAll()
								.where("customer", "=", "cus_owner")
								.execute(),
						);
						expect(snapshot).toEqual([]);
						expect(
							yield* Effect.promise(() =>
								database
									.selectFrom("product")
									.selectAll()
									.where("customer", "=", "cus_owner")
									.execute(),
							),
						).toHaveLength(1);
					}),
				),
			);
		});
	},
);
