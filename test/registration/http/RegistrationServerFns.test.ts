import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { assignRoleFx } from "~/role/fx/assignRoleFx";
import { readUserRolesFx } from "~/role/fx/readUserRolesFx";
import { readUserLicensesFx } from "~/license/fx/readUserLicensesFx";
import { createFixtureFx } from "./RegistrationServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Registration identity settlement", () => {
	it("derives the fixed user grant from the live verified session, retains root and retries an atomic failed Terms/role write", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { completeRegistrationFn, database, user, other, pool, upstreamFn } =
						yield* createFixtureFx;
					yield* assignRoleFx({
						database,
						grant: {
							user,
							role: "root",
						},
					});
					expect(
						(yield* Effect.promise(() =>
							completeRegistrationFn({
								user: other,
								role: "root",
							}),
						)).status,
					).toBe(400);
					yield* Effect.tryPromise(() =>
						pool.query(
							"ALTER TABLE user_role ADD CONSTRAINT test_failure CHECK (role <> '\"user\"')",
						),
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						503,
					);
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("user_terms").selectAll().execute(),
						),
					).toEqual([]);
					yield* Effect.tryPromise(() =>
						pool.query("ALTER TABLE user_role DROP CONSTRAINT test_failure"),
					);
					for (let attempt = 0; attempt < 2; attempt++) {
						const response = yield* Effect.promise(() => completeRegistrationFn());
						expect(response.status).toBe(200);
						expect(yield* Effect.promise(() => response.json())).toEqual({
							id: user,
							email: "player@example.test",
						});
					}
					expect(
						upstreamFn.mock.calls.every(
							([input]) =>
								new URL(
									input instanceof Request ? input.url : input.toString(),
								).searchParams.get("disableCookieCache") === "true",
						),
					).toBe(true);
					expect(
						yield* readUserRolesFx({
							database,
							user,
						}),
					).toEqual([
						"root",
						"user",
					]);
					expect(
						yield* readUserRolesFx({
							database,
							user: other,
						}),
					).toEqual([]);
					expect(
						yield* readUserLicensesFx({
							database,
							user,
						}),
					).toEqual([]);
				}),
			),
		);
	});
	it("rejects expired, unverified, mismatched and absent managed sessions without granting a role", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { completeRegistrationFn, state, database, user } =
						yield* createFixtureFx;
					for (const mode of [
						"expired",
						"unverified",
						"mismatch",
						"none",
					] as const) {
						state.mode = mode;
						expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
							401,
						);
					}
					state.mode = "unavailable";
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						503,
					);
					expect(
						yield* readUserRolesFx({
							database,
							user,
						}),
					).toEqual([]);
				}),
			),
		);
	});
});
