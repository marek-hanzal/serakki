import { randomUUID } from "node:crypto";
import { Deferred, Effect, Fiber, Result } from "effect";
import { describe, expect, it } from "vitest";
import { ensureStripeCustomerFx } from "~/stripe/fx/ensureStripeCustomerFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

const createFixtureFx = Effect.gen(function* () {
	const { database, pool } = yield* createTestPostgresFx();
	const user = yield* Effect.sync(() => ({
		id: randomUUID(),
		email: "player@example.test",
	}));
	const other = yield* Effect.sync(randomUUID);
	yield* Effect.tryPromise(() =>
		pool.query(
			`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest(ARRAY[$1, $2]::uuid[]) AS id`,
			[
				user.id,
				other,
			],
		),
	);
	yield* Effect.tryPromise(() =>
		pool.query('INSERT INTO user_terms ("user", at) VALUES ($1, now())', [
			user.id,
		]),
	);
	return {
		database,
		user,
		other,
	};
});

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Stripe Customer binding", () => {
	it("settles concurrent identical Customer returns as one exact binding and reuses it without another provider call", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, user } = yield* createFixtureFx;
					const started = yield* Deferred.make<void>();
					const release = yield* Deferred.make<void>();
					const id = "cus_same_account";
					let calls = 0;
					const customer = {
						createFx: () =>
							Effect.gen(function* () {
								calls++;
								if (calls === 8) yield* Deferred.succeed(started, undefined);
								yield* Deferred.await(release);
								return id;
							}),
					};
					const props = {
						database,
						user,
						customer,
					};
					// Every request has read the missing binding before any provider result can settle.
					const pending = yield* Effect.all(
						Array.from(
							{
								length: 8,
							},
							() => ensureStripeCustomerFx(props).pipe(Effect.result),
						),
						{
							concurrency: "unbounded",
						},
					).pipe(Effect.forkChild);
					yield* Deferred.await(started);
					yield* Deferred.succeed(release, undefined);
					const results = yield* Fiber.join(pending);
					expect(results).toEqual(
						Array.from(
							{
								length: 8,
							},
							() => Result.succeed(id),
						),
					);
					expect(yield* ensureStripeCustomerFx(props)).toBe(id);
					expect(calls).toBe(8);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("stripe").selectAll().execute(),
						),
					).toEqual([
						{
							user: user.id,
							customer: id,
						},
					]);
				}),
			),
		);
	});

	it.each([
		"account",
		"customer",
	] as const)(
		"rejects a conflicting %s binding installed during Customer creation without replacing or borrowing it",
		async (conflict) => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const { database, user, other } = yield* createFixtureFx;
						const id = "cus_returned";
						const stored = {
							user: conflict === "account" ? user.id : other,
							customer: conflict === "account" ? "cus_existing" : id,
						};
						const result = yield* ensureStripeCustomerFx({
							database,
							user,
							customer: {
								createFx: () =>
									Effect.gen(function* () {
										// Another completion commits after this request's first read.
										yield* Effect.promise(() =>
											database.insertInto("stripe").values(stored).execute(),
										);
										return id;
									}),
							},
						}).pipe(Effect.result);
						expect(result).toMatchObject({
							_tag: "Failure",
							failure: {
								reason: "source",
							},
						});
						expect(
							yield* Effect.promise(() =>
								database.selectFrom("stripe").selectAll().execute(),
							),
						).toEqual([
							stored,
						]);
					}),
				),
			);
		},
	);
});
