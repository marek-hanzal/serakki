import { Deferred, Effect, Fiber } from "effect";
import { describe, expect, it } from "vitest";
import { syncStripeLicensesFx } from "~/stripe/fx/syncStripeLicensesFx";
import type { LicenseStateSchema } from "~/stripe/schema/LicenseStateSchema";
import { createFixtureFx } from "./syncStripeLicensesFx.test/fixture";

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
						let current: LicenseStateSchema.Type = "active";
						const reads: string[] = [];
						const source = {
							readOutcomesFx: (customer: string) =>
								Effect.gen(function* () {
									reads.push(customer);
									const state = current;
									if (reads.length === 1) {
										yield* Deferred.succeed(started, undefined);
										yield* Deferred.await(release);
									}
									return [
										{
											product: "prod_mini",
											license: "serakki-mini",
											state,
										},
									];
								}),
						};
						const a = yield* syncStripeLicensesFx({
							database,
							source,
							customer: "cus_owner",
						}).pipe(Effect.forkChild);
						yield* Deferred.await(started);
						const b = yield* syncStripeLicensesFx({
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
							yield* syncStripeLicensesFx({
								database,
								source,
								customer: "cus_other",
							}),
						).toEqual([
							{
								product: "prod_mini",
								license: "serakki-mini",
								state: "active",
							},
						]);
						current = "inactive";
						yield* Deferred.succeed(release, undefined);
						expect((yield* Fiber.join(a))[0]?.state).toBe("active");
						expect((yield* Fiber.join(b))[0]?.state).toBe("inactive");
						expect(reads).toEqual([
							"cus_owner",
							"cus_other",
							"cus_owner",
						]);
						const history = yield* Effect.tryPromise(() =>
							database
								.selectFrom("stripe_license")
								.select([
									"state",
									"at",
								])
								.where("customer", "=", "cus_owner")
								.orderBy("at", "desc")
								.execute(),
						);
						expect(history.map((row) => row.state)).toEqual([
							"inactive",
							"active",
						]);
						expect(history[0]?.at.getTime()).toBeGreaterThanOrEqual(
							history[1]?.at.getTime() ?? 0,
						);
					}),
				),
			);
		});
	},
);
