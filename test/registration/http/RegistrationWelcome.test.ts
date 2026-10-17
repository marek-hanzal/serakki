import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createFixtureFx } from "./RegistrationServerFns.test/fixture";
import { readUserRolesFx } from "~/role/fx/readUserRolesFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Registration welcome boundary", () => {
	it("sends only after verified acceptance, role and customer settlement, without resending on completed revisits", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const {
						requestRegistrationFn,
						completeRegistrationFn,
						state,
						database,
						stripeFn,
						mailFn,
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
					expect(mailFn).not.toHaveBeenCalled();
					state.mode = "none";
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						401,
					);
					expect(mailFn).not.toHaveBeenCalled();
					state.mode = "valid";
					stripeFn.mockResolvedValueOnce(
						new Response(null, {
							status: 401,
						}),
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						503,
					);
					expect(mailFn).not.toHaveBeenCalled();
					mailFn.mockImplementation(async () => {
						expect(
							await database.selectFrom("user_terms").select("user").execute(),
						).toEqual([
							{
								user,
							},
						]);
						expect(
							await Effect.runPromise(
								readUserRolesFx({
									database,
									user,
								}),
							),
						).toEqual([
							"user",
						]);
						expect(await database.selectFrom("stripe").selectAll().execute()).toEqual([
							{
								user,
								customer: `cus_${user}`,
							},
						]);
						return Response.json({
							id: "resend-welcome",
						});
					});
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					expect(mailFn).toHaveBeenCalledTimes(1);
					expect(
						new Headers(mailFn.mock.calls[0]?.[1]?.headers).get("idempotency-key"),
					).toMatch(/^welcome\/[a-f0-9]{64}$/);
				}),
			),
		);
	});

	it("returns the completed account even when welcome delivery fails permanently", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { completeRegistrationFn, database, mailFn, user } =
						yield* createFixtureFx;
					mailFn.mockResolvedValueOnce(
						new Response(null, {
							status: 401,
						}),
					);
					expect((yield* Effect.promise(() => completeRegistrationFn())).status).toBe(
						200,
					);
					expect(mailFn).toHaveBeenCalledTimes(1);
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
					expect(
						yield* readUserRolesFx({
							database,
							user,
						}),
					).toEqual([
						"user",
					]);
				}),
			),
		);
	});
});
