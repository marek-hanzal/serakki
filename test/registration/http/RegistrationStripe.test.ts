import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createFixtureFx } from "./RegistrationServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Registration Customer settlement", () => {
	it("persists a returned Customer while the caller disconnects during a blocked SQL insert", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx;
					const { database, pool, user, registration, requestFn, invokeFn } = fixture;
					const blocker = yield* Effect.acquireRelease(
						Effect.promise(() => pool.connect()),
						(client) =>
							Effect.promise(async () => {
								await client.query("ROLLBACK");
								client.release();
							}),
					);
					yield* Effect.promise(async () => {
						await blocker.query("BEGIN");
						await blocker.query(
							'INSERT INTO stripe ("user", customer) VALUES ($1, $2)',
							[
								user,
								`cus_${user}`,
							],
						);
					});
					const controller = new AbortController();
					const pending = invokeFn(
						registration.registrationCompleteFn,
						undefined,
						requestFn("POST", undefined, controller.signal),
					).catch(() => undefined);
					let waiting = false;
					for (let attempt = 0; attempt < 100 && !waiting; attempt++) {
						const result = yield* Effect.promise(() =>
							pool.query(
								"SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'transactionid' AND query LIKE 'insert into \"stripe\"%'",
							),
						);
						waiting = result.rows.length > 0;
						if (!waiting) yield* Effect.sleep(10);
					}
					expect(waiting).toBe(true);
					controller.abort();
					// Roll back the competing row: only the accepted operation can persist this binding.
					yield* Effect.promise(() => blocker.query("ROLLBACK"));
					yield* Effect.promise(() => pending);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("stripe").selectAll().execute(),
						),
					).toEqual([
						{
							user,
							customer: `cus_${user}`,
						},
					]);
				}),
			),
		);
	});
	it("creates only after verified completion, shares one operation across concurrent calls and reuses the persisted binding", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const {
						requestRegistrationFn,
						completeRegistrationFn,
						database,
						stripeFn,
						user,
					} = yield* createFixtureFx;
					expect(
						(yield* Effect.promise(() =>
							requestRegistrationFn({
								email: "player@example.test",
								terms: true,
							}),
						)).status,
					).toBe(200);
					expect(stripeFn).not.toHaveBeenCalled();
					const responses = yield* Effect.promise(() =>
						Promise.all(
							Array.from(
								{
									length: 6,
								},
								() => completeRegistrationFn(),
							),
						),
					);
					for (const response of responses) expect(response.status).toBe(200);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("stripe").selectAll().execute(),
						),
					).toEqual([
						{
							user,
							customer: `cus_${user}`,
						},
					]);
					const keys = stripeFn.mock.calls.map(([, init]) =>
						new Headers(init?.headers).get("Idempotency-Key"),
					);
					expect(keys.length).toBeGreaterThan(0);
					expect(new Set(keys).size).toBe(1);
					for (const [, init] of stripeFn.mock.calls)
						expect(String(init?.body)).toBe("email=player%40example.test");
					stripeFn.mockClear();
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					expect(stripeFn).not.toHaveBeenCalled();
				}),
			),
		);
	});

	it("keeps incomplete setup retryable after provider or binding-write failure and preserves the first acceptance and operation key", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const {
						requestRegistrationFn,
						completeRegistrationFn,
						database,
						stripeFn,
						pool,
					} = yield* createFixtureFx;
					stripeFn.mockResolvedValueOnce(
						new Response(null, {
							status: 401,
						}),
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						503,
					);
					const accepted = yield* Effect.promise(() =>
						database.selectFrom("user_terms").selectAll().execute(),
					);
					expect(
						(yield* Effect.promise(() =>
							requestRegistrationFn({
								email: "player@example.test",
								terms: true,
							}),
						)).status,
					).toBe(200);
					yield* Effect.promise(() =>
						pool.query("ALTER TABLE stripe ADD CONSTRAINT test_failure CHECK (false)"),
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						503,
					);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("stripe").selectAll().execute(),
						),
					).toEqual([]);
					yield* Effect.promise(() =>
						pool.query("ALTER TABLE stripe DROP CONSTRAINT test_failure"),
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("user_terms").selectAll().execute(),
						),
					).toEqual(accepted);
					expect(stripeFn).toHaveBeenCalledTimes(3);
					expect(
						new Set(
							stripeFn.mock.calls.map(([, init]) =>
								new Headers(init?.headers).get("Idempotency-Key"),
							),
						).size,
					).toBe(1);
				}),
			),
		);
	});

	it("does not extend an unresolved operation by revisiting Welcome and lets an existing binding recover an old account", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const {
						requestRegistrationFn,
						completeRegistrationFn,
						database,
						stripeFn,
						pool,
						user,
					} = yield* createFixtureFx;
					stripeFn.mockResolvedValueOnce(
						new Response(null, {
							status: 401,
						}),
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						503,
					);
					yield* Effect.promise(() =>
						pool.query("UPDATE user_terms SET at = now() - interval '25 hours'"),
					);
					stripeFn.mockClear();
					expect(
						(yield* Effect.promise(() =>
							requestRegistrationFn({
								email: "player@example.test",
								terms: true,
							}),
						)).status,
					).toBe(200);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						503,
					);
					expect(stripeFn).not.toHaveBeenCalled();
					yield* Effect.promise(() =>
						database
							.insertInto("stripe")
							.values({
								user,
								customer: "cus_reconciled",
							})
							.execute(),
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					expect(stripeFn).not.toHaveBeenCalled();
				}),
			),
		);
	});
});
