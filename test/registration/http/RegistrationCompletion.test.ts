import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readUserRolesFx } from "~/role/fx/readUserRolesFx";
import { createFixtureFx } from "./RegistrationServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Welcome account completion", () => {
	it("records the first verified Welcome time without a registration cookie and keeps revisits read-only, including revoked roles", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const {
						requestRegistrationFn,
						completeRegistrationFn,
						database,
						user,
						pool,
						stripeFn,
						mailFn,
					} = yield* createFixtureFx;
					yield* Effect.promise(() =>
						requestRegistrationFn({
							email: "player@example.test",
							terms: true,
						}),
					);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("user_terms").selectAll().execute(),
						),
					).toEqual([]);
					const before = Date.now();
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					const terms = yield* Effect.promise(() =>
						database.selectFrom("user_terms").selectAll().execute(),
					);
					expect(terms).toHaveLength(1);
					expect(terms[0]?.user).toBe(user);
					expect(terms[0]?.at.getTime()).toBeGreaterThanOrEqual(before);
					expect(terms[0]?.at.getTime()).toBeLessThanOrEqual(Date.now());
					yield* Effect.promise(() =>
						database.deleteFrom("user_role").where("user", "=", user).execute(),
					);
					stripeFn.mockClear();
					mailFn.mockClear();
					// Even conflict-ignored inserts must not be attempted on a completed revisit.
					yield* Effect.promise(() =>
						pool.query(
							"ALTER TABLE user_terms ADD CONSTRAINT reject_write CHECK (false) NOT VALID",
						),
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("user_terms").selectAll().execute(),
						),
					).toEqual(terms);
					expect(
						yield* readUserRolesFx({
							database,
							user,
						}),
					).toEqual([]);
					expect(stripeFn).not.toHaveBeenCalled();
					expect(mailFn).not.toHaveBeenCalled();
					yield* Effect.promise(() =>
						pool.query('DELETE FROM auth."user" WHERE id = $1', [
							user,
						]),
					);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("user_terms").selectAll().execute(),
						),
					).toEqual([]);
				}),
			),
		);
	});
});
