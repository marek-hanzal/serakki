import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { assignRoleFx } from "~/role/fx/assignRoleFx";
import { readUserRolesFx } from "~/role/fx/readUserRolesFx";
import { createFixtureFx } from "./RegistrationServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Registration identity settlement", () => {
	it("allows new and unfinished identities to request links but reports a completed email without another send or receipt", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { requestRegistrationFn, completeRegistrationFn, upstreamFn, database } =
						yield* createFixtureFx;
					for (const email of [
						"new@example.test",
						"player@example.test",
						"player@example.test",
					]) {
						const response = yield* Effect.promise(() =>
							requestRegistrationFn({
								email,
								terms: true,
							}),
						);
						expect(response.status).toBe(200);
						expect(response.headers.getSetCookie()).toEqual([
							expect.stringContaining("__Secure-serakki.registration="),
						]);
					}
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					const accepted = yield* Effect.promise(() =>
						database.selectFrom("user_terms").selectAll().execute(),
					);
					upstreamFn.mockClear();
					const response = yield* Effect.promise(() =>
						requestRegistrationFn({
							email: "PLAYER@example.test",
							terms: true,
						}),
					);
					expect(response.status).toBe(409);
					expect(response.headers.get("cache-control")).toBe("no-store");
					expect(response.headers.getSetCookie()).toEqual([]);
					expect(upstreamFn).not.toHaveBeenCalled();
					// An already-issued confirmation still completes idempotently after the new entry check.
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("user_terms").selectAll().execute(),
						),
					).toEqual(accepted);
				}),
			),
		);
	});
	it("keeps provider rejection and lookup failure separate from a completed email", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { requestRegistrationFn, state, upstreamFn, pool } =
						yield* createFixtureFx;
					for (const failure of [
						429,
						409,
						503,
						"transport",
					] as const) {
						state.sendStatus = failure === "transport" ? 200 : failure;
						state.sendFailure = failure === "transport";
						const response = yield* Effect.promise(() =>
							requestRegistrationFn({
								email: "player@example.test",
								terms: true,
							}),
						);
						expect(response.status).toBe(failure === 429 ? 429 : 503);
						expect(response.headers.getSetCookie()).toEqual([]);
					}
					upstreamFn.mockClear();
					yield* Effect.promise(() => pool.query("DROP TABLE user_terms"));
					const response = yield* Effect.promise(() =>
						requestRegistrationFn({
							email: "player@example.test",
							terms: true,
						}),
					);
					expect(response.status).toBe(503);
					expect(response.headers.getSetCookie()).toEqual([]);
					expect(upstreamFn).not.toHaveBeenCalled();
				}),
			),
		);
	});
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
